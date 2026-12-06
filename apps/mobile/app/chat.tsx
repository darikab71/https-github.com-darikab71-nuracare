import React, { useState, useRef, useEffect } from 'react';
import { 
  View, 
  Text, 
  TextInput, 
  TouchableOpacity, 
  StyleSheet, 
  KeyboardAvoidingView, 
  Platform, 
  ScrollView, 
  ActivityIndicator,
  Alert
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Send, Bot, ArrowLeft, Mic, MicOff, AlertTriangle, Globe, Sparkles, CheckCircle2, ShieldAlert } from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useChatStore } from '../src/store';
import { useProfile } from '../src/context/ProfileContext';
import { useTheme } from '../src/context/ThemeContext';
import { TourAnchor } from '../src/context/TourContext';
import { SupportedLanguage, SUPPORTED_LANGUAGES } from '../src/ai/aiTypes';
import { TRILINGUAL_PROMPTS } from '../src/ai/trilingualPrompts';
import { classifyHealthQuery } from '../src/ai/safetyClassifier';
import { buildMinimizedContext } from '../src/ai/contextMinimizer';
import PermissionExplanationModal from '../src/permissions/components/PermissionExplanationModal';
import { permissionService } from '../src/permissions/permissionService';
import { nuraAgentEngine, AgentProcessResult } from '../src/services/nura/nuraAgentEngine';
import { nuraToolExecutor } from '../src/services/nura/nuraToolExecutor';

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const { prompt: paramPrompt } = useLocalSearchParams<{ prompt?: string }>();
  const { messages, addMessage } = useChatStore() as any;
  const { profile } = useProfile();
  const { theme, isDark } = useTheme();
  
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedLanguage>('en');
  const [input, setInput] = useState(paramPrompt || '');
  const [isLoading, setIsLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [emergencyAlert, setEmergencyAlert] = useState<string | null>(null);
  const [showMicModal, setShowMicModal] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<{ toolName: string; params: any; prompt: string } | null>(null);
  
  const scrollViewRef = useRef<ScrollView>(null);
  const prompts = TRILINGUAL_PROMPTS[selectedLanguage];

  useEffect(() => {
    if (paramPrompt && !input) {
      setInput(paramPrompt);
    }
  }, [paramPrompt]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userText = input.trim();
    setInput('');
    setEmergencyAlert(null);

    // 1. Safety Classification
    const safety = classifyHealthQuery(userText);
    if (!safety.safeToProceed && safety.emergencyGuidance) {
      setEmergencyAlert(safety.emergencyGuidance);
      addMessage({
        id: `msg_${Date.now()}`,
        role: 'user',
        content: userText,
        created_at: new Date().toISOString()
      });
      addMessage({
        id: `msg_${Date.now() + 1}`,
        role: 'assistant',
        content: safety.emergencyGuidance,
        created_at: new Date().toISOString()
      });
      return;
    }

    // 2. Add user message
    const userMsg = {
      id: `msg_${Date.now()}`,
      role: 'user',
      content: userText,
      created_at: new Date().toISOString()
    };
    addMessage(userMsg);
    setIsLoading(true);

    try {
      // Execute through Nura Agent Engine
      const agentResult = await nuraAgentEngine.processUserMessage(userText, profile?.id);
      
      if (agentResult.pendingConfirmation) {
        setPendingConfirmation(agentResult.pendingConfirmation);
      }

      let responseText = agentResult.textResponse;

      // If no device tools were matched, attempt real online AI consultation
      if ((!agentResult.executedSteps || agentResult.executedSteps.length === 0) && !agentResult.pendingConfirmation) {
        try {
          const apiMessages = [...(messages || []), userMsg].slice(-8).map((m: any) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content
          }));

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 12000);

          const aiRes = await fetch('https://nuracare.pro.et/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: apiMessages,
              profile: profile || {},
              lang: selectedLanguage
            }),
            signal: controller.signal
          });
          clearTimeout(timeoutId);

          if (aiRes.ok) {
            const rawText = await aiRes.text();
            const lines = rawText.split('\n');
            let accumulated = '';
            for (const line of lines) {
              if (line.startsWith('data: ') && !line.includes('[DONE]')) {
                try {
                  const chunk = JSON.parse(line.slice(6));
                  accumulated += chunk.choices?.[0]?.delta?.content || '';
                } catch {}
              }
            }
            if (accumulated.trim()) {
              responseText = accumulated.trim();
            }
          }
        } catch {
          // Graceful fallback to local response if offline
        }
      }

      addMessage({
        id: `msg_${Date.now() + 1}`,
        role: 'assistant',
        content: responseText,
        executedSteps: agentResult.executedSteps,
        created_at: new Date().toISOString()
      });
    } catch (err) {
      addMessage({
        id: `msg_${Date.now() + 1}`,
        role: 'assistant',
        content: `I encountered an unexpected issue processing that request. Please try again.`,
        created_at: new Date().toISOString()
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingConfirmation) return;
    setIsLoading(true);
    const result = await nuraToolExecutor.execute(pendingConfirmation.toolName, pendingConfirmation.params, profile?.id);
    setPendingConfirmation(null);
    addMessage({
      id: `msg_${Date.now()}`,
      role: 'assistant',
      content: result.success ? `Confirmed: ${result.message}` : `Action failed: ${result.message}`,
      created_at: new Date().toISOString()
    });
    setIsLoading(false);
  };

  const handleCancelAction = () => {
    setPendingConfirmation(null);
    addMessage({
      id: `msg_${Date.now()}`,
      role: 'assistant',
      content: `Action cancelled. Nothing was changed.`,
      created_at: new Date().toISOString()
    });
  };

  const handleVoicePress = async () => {
    if (isRecording) {
      setIsRecording(false);
      return;
    }
    const hasPermission = await permissionService.checkPermission('microphone');
    if (!hasPermission) {
      setShowMicModal(true);
      return;
    }
    toggleRecording();
  };

  const toggleRecording = () => {
    if (!isRecording) {
      setIsRecording(true);
      setTimeout(() => {
        setIsRecording(false);
        const samplePrompt = selectedLanguage === 'am' 
          ? 'ስለ ጾም ምግብና የሰውነት ዕረፍት ንገረኝ'
          : selectedLanguage === 'om'
          ? 'Soorata soomaa fi boqonnaa naaf ibsi'
          : 'Can you give me a personalized recovery summary for today?';
        setInput(samplePrompt);
      }, 3500);
    } else {
      setIsRecording(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      style={[styles.container, { backgroundColor: theme.background }]} 
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            paddingTop: Math.max(insets.top, 16) + 8,
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: theme.surfaceElevated }]}
          activeOpacity={0.7}
        >
          <ArrowLeft size={20} color={theme.textPrimary} />
        </TouchableOpacity>
        <View style={[styles.botBadge, { backgroundColor: theme.accent }]}>
          <Bot size={20} color="#ffffff" />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>Nura AI Companion</Text>
          <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>Private • Localized Health Intelligence</Text>
        </View>
      </View>

      {/* Language Selector Bar */}
      <View style={[styles.languageBar, { backgroundColor: theme.surface, borderBottomColor: theme.borderSubtle }]}>
        <Globe size={14} color={theme.textTertiary} />
        {SUPPORTED_LANGUAGES.map((lang) => (
          <TouchableOpacity
            key={lang.code}
            onPress={() => setSelectedLanguage(lang.code)}
            style={[
              styles.langChip,
              { backgroundColor: theme.surfaceElevated },
              selectedLanguage === lang.code && { backgroundColor: theme.accentDeep, borderColor: theme.accent, borderWidth: 1 }
            ]}
            activeOpacity={0.7}
          >
            <Text style={[
              styles.langText,
              { color: theme.textSecondary },
              selectedLanguage === lang.code && { color: theme.accent, fontWeight: '700' }
            ]}>
              {lang.nativeLabel}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Emergency Guidance Banner */}
      {emergencyAlert && (
        <View style={[styles.emergencyBanner, { backgroundColor: theme.errorBackground, borderColor: theme.error + '40' }]}>
          <AlertTriangle size={18} color={theme.error} />
          <Text style={[styles.emergencyText, { color: theme.error }]}>{emergencyAlert}</Text>
        </View>
      )}

      {/* Messages */}
      <ScrollView 
        ref={scrollViewRef} 
        style={styles.chatArea} 
        contentContainerStyle={styles.chatContent}
        onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        showsVerticalScrollIndicator={false}
      >
        {messages.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={[styles.emptyIconCircle, { backgroundColor: theme.accentGlow }]}>
              <Sparkles size={36} color={theme.accent} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>{prompts.greeting}</Text>
            <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>
              Ask in English, Amharic (አማርኛ), or Afaan Oromo. Nura provides personalized lifestyle guidance.
            </Text>
            <View style={[styles.disclaimerPill, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={[styles.disclaimerText, { color: theme.textTertiary }]}>{prompts.disclaimers}</Text>
            </View>
          </View>
        ) : (
          messages.map((msg: any) => {
            const isUser = msg.role === 'user';
            return (
              <View 
                key={msg.id} 
                style={[
                  styles.messageBubble, 
                  isUser 
                    ? [styles.userBubble, { backgroundColor: theme.userBubble }] 
                    : [styles.aiBubble, { backgroundColor: theme.aiBubble, borderColor: theme.aiBubbleBorder }]
                ]}
              >
                <Text style={[
                  styles.messageText, 
                  isUser ? [styles.userText, { color: theme.userBubbleText }] : [styles.aiText, { color: theme.aiBubbleText }]
                ]}>
                  {msg.content}
                </Text>

                {/* Subtle Action Trace */}
                {!isUser && msg.executedSteps && msg.executedSteps.length > 0 && (
                  <View style={styles.actionTraceContainer}>
                    {msg.executedSteps.map((step: any, idx: number) => (
                      <View key={idx} style={[styles.actionTraceChip, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}>
                        <CheckCircle2 size={12} color={theme.accent} />
                        <Text style={[styles.actionTraceText, { color: theme.textSecondary }]}>
                          {step.result?.message || step.toolName}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            );
          })
        )}

        {isLoading && (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={theme.accent} />
            <Text style={[styles.loadingText, { color: theme.textTertiary }]}>Nura is thinking...</Text>
          </View>
        )}
      </ScrollView>

      {/* Confirmation Required Card */}
      {pendingConfirmation && (
        <View style={[styles.confirmationCard, { backgroundColor: theme.surfaceModal, borderColor: theme.borderElevated }]}>
          <View style={styles.confirmationHeader}>
            <ShieldAlert size={18} color={theme.warning} />
            <Text style={[styles.confirmationTitle, { color: theme.textPrimary }]}>Authorization Required</Text>
          </View>
          <Text style={[styles.confirmationPrompt, { color: theme.textSecondary }]}>
            {pendingConfirmation.prompt}
          </Text>
          <View style={styles.confirmationBtnRow}>
            <TouchableOpacity onPress={handleCancelAction} style={[styles.confirmCancelBtn, { backgroundColor: theme.surfaceElevated }]}>
              <Text style={[styles.confirmCancelText, { color: theme.textSecondary }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleConfirmAction} style={[styles.confirmActionBtn, { backgroundColor: theme.accent }]}>
              <Text style={styles.confirmActionText}>Confirm Action</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Voice Recording Waveform Indicator */}
      {isRecording && (
        <View style={[styles.recordingBar, { backgroundColor: theme.errorBackground }]}>
          <Text style={[styles.recordingText, { color: theme.error }]}>Listening in {SUPPORTED_LANGUAGES.find(l => l.code === selectedLanguage)?.nativeLabel}...</Text>
          <TouchableOpacity style={[styles.stopRecordBtn, { backgroundColor: theme.error }]} onPress={toggleRecording}>
            <Text style={styles.stopRecordText}>Done</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Input Area */}
      {/* Input Area */}
      <TourAnchor
        tourId="chat"
        style={[
          styles.inputArea,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            paddingBottom: Math.max(insets.bottom, 12) + 6,
          },
        ]}
      >
        <TouchableOpacity 
          style={[
            styles.micBtn, 
            { backgroundColor: isRecording ? theme.error : theme.accentGlow },
            isRecording && styles.micBtnActive
          ]} 
          onPress={handleVoicePress}
          activeOpacity={0.7}
        >
          {isRecording ? <MicOff size={20} color="#ffffff" /> : <Mic size={20} color={theme.accent} />}
        </TouchableOpacity>

        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: theme.inputBackground,
              borderColor: theme.inputBorder,
              color: theme.inputText,
            }
          ]}
          value={input}
          onChangeText={setInput}
          placeholder={prompts.placeholder}
          placeholderTextColor={theme.placeholderText}
          multiline
          maxLength={400}
        />

        <TouchableOpacity 
          style={[
            styles.sendBtn, 
            { backgroundColor: theme.accent },
            !input.trim() && { backgroundColor: isDark ? theme.surfaceElevated : '#cbd5e1' }
          ]} 
          onPress={handleSend}
          disabled={!input.trim() || isLoading}
          activeOpacity={0.8}
        >
          <Send size={18} color="#ffffff" />
        </TouchableOpacity>
      </TourAnchor>

      {/* Microphone Permission Explanation Modal */}
      <PermissionExplanationModal
        visible={showMicModal}
        type="microphone"
        onCancel={() => setShowMicModal(false)}
        onContinue={async () => {
          setShowMicModal(false);
          await permissionService.requestPermission('microphone');
          toggleRecording();
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: 16, 
    paddingVertical: 14, 
    borderBottomWidth: 1,
  },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  botBadge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  headerSubtitle: { fontSize: 12 },
  languageBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, gap: 8 },
  langChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14 },
  langText: { fontSize: 12, fontWeight: '600' },
  emergencyBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, marginHorizontal: 16, marginTop: 12, borderRadius: 14, borderWidth: 1 },
  emergencyText: { flex: 1, fontSize: 12, lineHeight: 18, fontWeight: '600' },
  chatArea: { flex: 1 },
  chatContent: { padding: 16, paddingBottom: 24 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, marginTop: 60 },
  emptyIconCircle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  emptyTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  emptyDesc: { fontSize: 14, textAlign: 'center', lineHeight: 22, marginBottom: 16 },
  disclaimerPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  disclaimerText: { fontSize: 11, textAlign: 'center' },
  messageBubble: { maxWidth: '82%', borderRadius: 18, padding: 14, marginBottom: 12 },
  userBubble: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  aiBubble: { alignSelf: 'flex-start', borderBottomLeftRadius: 4, borderWidth: 1 },
  messageText: { fontSize: 15, lineHeight: 22 },
  userText: { fontWeight: '500' },
  aiText: { fontWeight: '400' },
  loadingContainer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 12 },
  loadingText: { fontSize: 13, fontStyle: 'italic' },
  recordingBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  recordingText: { fontWeight: '700', fontSize: 13 },
  stopRecordBtn: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 10 },
  stopRecordText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
  inputArea: { flexDirection: 'row', alignItems: 'center', padding: 12, borderTopWidth: 1, gap: 10 },
  micBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  micBtnActive: {},
  input: { flex: 1, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, maxHeight: 100, borderWidth: 1 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  actionTraceContainer: { marginTop: 8, gap: 4 },
  actionTraceChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  actionTraceText: { fontSize: 12, fontWeight: '500' },
  confirmationCard: { margin: 16, padding: 16, borderRadius: 16, borderWidth: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 6, elevation: 3 },
  confirmationHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  confirmationTitle: { fontSize: 15, fontWeight: '700' },
  confirmationPrompt: { fontSize: 13, lineHeight: 18, marginBottom: 14 },
  confirmationBtnRow: { flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  confirmCancelBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  confirmCancelText: { fontSize: 13, fontWeight: '600' },
  confirmActionBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  confirmActionText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
});
