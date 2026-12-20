export interface ButtonDescriptor {
  ariaLabel: string;
  title: string;
  testId: string;
  text: string;
  disabled: boolean;
  isRedDestructive?: boolean;
  hasPhoneOrWaveIcon?: boolean;
  inSearchRegion?: boolean;
  inSidebar?: boolean;
  ariaPressed?: string | null;
}

export interface InCallSignals {
  authRequired: boolean;
  verificationRequired: boolean;
  customInCall: boolean;
  hasEndCallButton: boolean;
  hasMuteButton: boolean;
  hasStartCallButton: boolean;
  hasActiveCallMedia: boolean;
  rtcLiveCount?: number;
  remoteAudioLiveCount?: number;
  micLiveCount?: number;
  remoteEnded?: boolean;
  postCallTextVisible?: boolean;
}

const DICTATION_RE = /\b(dictat|dikte|speech[- ]to[- ]text|transcrib|kayıt|record|dictado|dictée)\b/i;
const SEARCH_NOISE_RE = /\b(search|web|history|sohbet.*ara|geçmiş.*ara|find|bul|attach|ekle|upload|yükle|send|gönder|share|paylaş|copy|kopyala|edit|düzenle|delete|sil|settings|ayarlar|new chat|yeni sohbet|menu|menü|sidebar|kenar çubuğu)\b/i;

const END_CALL_TESTID_RE = /(end[-_]?call|hang[-_]?up|stop[-_]?voice|close[-_]?voice|leave[-_]?call|disconnect[-_]?call|voice[-_]?end|call[-_]?end)/i;
// Strict word boundaries prevent matching "Send" / "Extend" / "Recommend"
const END_CALL_LABEL_RE = /(\bend\s+(the\s+)?(voice|call|session|conversation)\b|\bhang\s*up\b|\bleave\s+(the\s+)?(call|voice)\b|\bdisconnect(\s+(call|voice))?\b|\bstop\s+(voice|call)\b|\bclose\s+(voice|call)\b|\bexit\s+(voice|call)\b|aramayı\s*(bitir|sonlandır|kapat)|görüşmeyi\s*(bitir|sonlandır|kapat)|çağrıyı\s*(bitir|sonlandır|kapat)|sesli\s*(modu|aramayı|görüşmeyi)\s*(kapat|bitir|sonlandır)|finalizar\s*(llamada|voz)|colgar|terminer\s*(l['’]appel|la\s*voix)|raccrocher|结束通话|挂断)/i;

const START_CALL_TESTID_RE = /(composer[-_]?speech[-_]?button|start[-_]?call|start[-_]?voice|voice[-_]?mode|dot[-_]?call|phone[-_]?call|call[-_]?button|audio[-_]?call)/i;
const START_CALL_LABEL_RE = /(start\s*(a\s*)?(voice|call|phone|audio)|use\s*voice\s*mode|voice\s*(mode|call|chat)|call\s*(dot|assistant)?|phone\s*call|sesli\s*(mod|arama|görüşme|ara|başlat)|arama\s*başlat|çağrı\s*başlat|telefonla\s*ara|dot['’]?u\s*ara|iniciar\s*(llamada|voz)|modo\s*de\s*voz|démarrer\s*(l['’]appel|la\s*voix)|mode\s*vocal|语音通话|开始通话|语音模式)/i;
const START_CALL_SHORT_TEXT_RE = /^(call|voice|start call|start voice|ara|sesli ara|sesli mod|görüşme|llamar|appeler|通话|语音)$/i;

const MUTE_TESTID_RE = /(mute|unmute|mic[-_]?toggle|toggle[-_]?mic|voice[-_]?mic)/i;
// Require explicit mute/unmute phrasing so idle composer "Microphone" buttons never match
const MUTE_LABEL_RE = /(\b(un)?mute\b|turn\s*(on|off)\s*mic(rophone)?|(enable|disable)\s*mic(rophone)?|mikrofonu\s*(kapat|aç|sessize\s*al)|sessize\s*al|sesi\s*aç|sessizden\s*çıkar|silenciar|activar\s*micrófono|couper\s*le\s*micro|réactiver\s*le\s*micro|静音|取消静音)/i;

const UNMUTE_ACTIVE_RE = /(\bunmute\b|turn\s*on\s*mic|enable\s*mic|sesi\s*aç|mikrofonu\s*aç|sessizden\s*çıkar|activar\s*micrófono|réactiver\s*le\s*micro|取消静音)/i;
const MUTE_ACTIVE_RE = /(\bmute\b|turn\s*off\s*mic|disable\s*mic|sessize\s*al|mikrofonu\s*kapat|silenciar|couper\s*le\s*micro|静音)/i;

export const POST_CALL_ENDED_TEXT_RE = /(\b(voice\s+)?call\s+ended\b|\bcall\s+again\b|\bconversation\s+ended\b|\bdisconnected\b|görüşme\s+sona\s+erdi|arama\s+(sona\s+erdi|bitti)|tekrar\s+ara|llamada\s+finalizada|appel\s+terminé|通话已结束)/i;

function combineLabels(btn: ButtonDescriptor): string {
  return [btn.ariaLabel, btn.title, btn.text].filter(Boolean).join(' ').trim();
}

export function scoreStartCallButton(btn: ButtonDescriptor): number {
  if (btn.disabled) return -1;
  const combined = combineLabels(btn);
  const testId = btn.testId.trim();

  if (DICTATION_RE.test(combined) || DICTATION_RE.test(testId)) return -1;
  if (END_CALL_TESTID_RE.test(testId) || END_CALL_LABEL_RE.test(combined)) return -1;
  if (MUTE_TESTID_RE.test(testId) || MUTE_LABEL_RE.test(combined)) return -1;
  if (SEARCH_NOISE_RE.test(combined) || btn.inSearchRegion) return -1;

  let score = 0;

  if (START_CALL_TESTID_RE.test(testId)) {
    score += 100;
  }

  if (START_CALL_LABEL_RE.test(btn.ariaLabel) || START_CALL_LABEL_RE.test(btn.title)) {
    score += 90;
  } else if (START_CALL_LABEL_RE.test(btn.text)) {
    score += 75;
  }

  const trimmedText = btn.text.trim();
  const trimmedAria = btn.ariaLabel.trim();
  if (
    START_CALL_SHORT_TEXT_RE.test(trimmedAria) ||
    START_CALL_SHORT_TEXT_RE.test(trimmedText)
  ) {
    const isAmbiguousTurkishAra = /^ara$/i.test(trimmedAria) || /^ara$/i.test(trimmedText);
    if (isAmbiguousTurkishAra) {
      if (!btn.inSidebar && !btn.inSearchRegion && btn.hasPhoneOrWaveIcon) {
        score += 70;
      }
    } else {
      score += 65;
    }
  }

  if (score > 0 && btn.hasPhoneOrWaveIcon) {
    score += 15;
  }

  if (btn.inSidebar && score < 100) {
    score -= 40;
  }

  return score > 0 ? score : -1;
}

export function scoreEndCallButton(btn: ButtonDescriptor): number {
  if (btn.disabled) return -1;
  const combined = combineLabels(btn);
  const testId = btn.testId.trim();

  if (DICTATION_RE.test(combined) || MUTE_TESTID_RE.test(testId)) return -1;
  if (SEARCH_NOISE_RE.test(combined) && !END_CALL_TESTID_RE.test(testId)) return -1;

  let score = 0;

  if (END_CALL_TESTID_RE.test(testId)) {
    score += 110;
  }

  if (END_CALL_LABEL_RE.test(btn.ariaLabel) || END_CALL_LABEL_RE.test(btn.title)) {
    score += 95;
  } else if (END_CALL_LABEL_RE.test(btn.text)) {
    score += 80;
  }

  const shortClose = /^(end|stop|close|kapat|bitir|sonlandır)$/i;
  if (
    score === 0 &&
    btn.isRedDestructive &&
    (shortClose.test(btn.ariaLabel.trim()) ||
      shortClose.test(btn.title.trim()) ||
      shortClose.test(btn.text.trim()) ||
      btn.hasPhoneOrWaveIcon)
  ) {
    score += 70;
  }

  if (score > 0 && btn.isRedDestructive) {
    score += 20;
  }

  return score > 0 ? score : -1;
}

export function scoreMuteButton(btn: ButtonDescriptor): number {
  if (btn.disabled) return -1;
  const combined = combineLabels(btn);
  const testId = btn.testId.trim();

  if (DICTATION_RE.test(combined) || DICTATION_RE.test(testId)) return -1;
  if (END_CALL_TESTID_RE.test(testId) || END_CALL_LABEL_RE.test(combined)) return -1;

  let score = 0;

  if (MUTE_TESTID_RE.test(testId)) {
    score += 100;
  }

  if (MUTE_LABEL_RE.test(btn.ariaLabel) || MUTE_LABEL_RE.test(btn.title)) {
    score += 90;
  } else if (MUTE_LABEL_RE.test(btn.text)) {
    score += 70;
  }

  if (btn.inSidebar) {
    score -= 50;
  }

  return score > 0 ? score : -1;
}

export function inferMutedState(btn: ButtonDescriptor): boolean {
  const label = `${btn.ariaLabel} ${btn.title} ${btn.text}`.trim();
  if (UNMUTE_ACTIVE_RE.test(label)) {
    return true;
  }
  if (MUTE_ACTIVE_RE.test(label)) {
    if (btn.ariaPressed === 'true') {
      return true;
    }
    return false;
  }
  return btn.ariaPressed === 'true';
}

/**
 * Determines whether a voice call is genuinely active.
 * Priority order ensures that when ChatGPT Dot ends the call remotely:
 *   1. Explicit WebRTC/remote-audio/mic termination (remoteEnded) ends the call immediately.
 *   2. Returning to idle UI (Start Call visible, End/Mute absent) ends the call immediately
 *      even if a pooled RTCPeerConnection or cached <audio> element stays alive.
 *   3. Post-call "Call ended" banners override ambiguous states.
 */
export function determineInCall(signals: InCallSignals): boolean {
  if (signals.authRequired || signals.verificationRequired) {
    return false;
  }

  if (signals.remoteEnded) {
    return false;
  }

  // Idle DOM state: Start Call button returned and active call controls are gone.
  // Must take precedence over pooled/idle RTCPeerConnections or stale audio elements.
  if (
    signals.hasStartCallButton &&
    !signals.hasEndCallButton &&
    !signals.hasMuteButton &&
    !signals.customInCall
  ) {
    return false;
  }

  if (signals.postCallTextVisible && !signals.hasActiveCallMedia) {
    return false;
  }

  if (signals.customInCall || signals.hasEndCallButton) {
    return true;
  }

  if (signals.hasMuteButton && !signals.hasStartCallButton) {
    return true;
  }

  const rtcLive = signals.rtcLiveCount ?? 0;
  const remoteAudioLive = signals.remoteAudioLiveCount ?? 0;
  const micLive = signals.micLiveCount ?? 0;

  if (remoteAudioLive > 0 || (rtcLive > 0 && micLive > 0)) {
    return true;
  }

  return signals.hasActiveCallMedia;
}
