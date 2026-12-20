export type AppLanguage = 'en' | 'tr' | 'zh' | 'es' | 'fr';

export const SUPPORTED_LANGUAGES: ReadonlyArray<{
  code: AppLanguage;
  nativeName: string;
}> = [
  { code: 'en', nativeName: 'English' },
  { code: 'tr', nativeName: 'Türkçe' },
  { code: 'zh', nativeName: '中文 (简体)' },
  { code: 'es', nativeName: 'Español' },
  { code: 'fr', nativeName: 'Français' },
];

export const DEFAULT_LANGUAGE: AppLanguage = 'en';

export interface Translations {
  appName: string;
  orbAriaLabel: string;
  statusReady: string;
  statusConnecting: string;
  statusInCall: string;
  statusMuted: string;
  statusListening: string;
  statusDotSpeaking: string;
  statusCallEnded: string;
  statusCallCancelled: string;
  statusAuthRequired: string;
  statusVerificationRequired: string;
  statusFallbackOpened: string;
  statusVerifyTimeoutOpened: string;
  statusSessionCleared: string;
  statusConnectionError: (details: string) => string;

  trayTooltipIdle: string;
  trayTooltipConnecting: string;
  trayTooltipInCall: string;

  menuStartCall: string;
  menuEndCall: string;
  menuCancelConnecting: string;
  menuSignIn: string;
  menuMuteMic: string;
  menuUnmuteMic: string;
  menuShowDotWindow: string;
  menuHideDotWindow: string;
  menuShowOrb: string;
  menuHideOrb: string;
  menuAlwaysOnTop: string;
  menuPickAvatar: string;
  menuResetPosition: string;
  menuLanguage: string;
  menuSettings: string;
  menuCheckUpdates: string;
  menuAutoLaunch: string;
  menuQuit: string;

  hudAriaControls: string;
  hudLabelApp: string;
  hudConnecting: string;
  hudMuteTitle: string;
  hudUnmuteTitle: string;
  hudChatTitle: string;
  hudEndTitle: string;
  hudCancelTitle: string;

  dialogPickAvatarTitle: string;
  dialogPickAvatarFilter: string;

  updateChecking: string;
  updateUpToDateTitle: string;
  updateUpToDateMessage: (version: string) => string;
  updateAvailableTitle: string;
  updateAvailableMessage: (latest: string, current: string) => string;
  updateDownloadedTitle: string;
  updateDownloadedMessage: (version: string) => string;
  updateErrorTitle: string;
  updateErrorMessage: (reason: string) => string;
  updateBtnInstall: string;
  updateBtnOpenRelease: string;
  updateBtnRestartNow: string;
  updateBtnLater: string;

  settingsWindowTitle: string;
  settingsSubtitle: string;
  settingsSaved: string;
  settingsSectionAppearance: string;
  settingsOrbSize: string;
  settingsOrbSizeHint: string;
  settingsCustomAvatar: string;
  settingsCustomAvatarHint: string;
  settingsBtnBrowse: string;
  settingsBtnDefault: string;
  settingsShowMiniHud: string;
  settingsShowMiniHudHint: string;
  settingsMacDynamicIsland: string;
  settingsMacDynamicIslandHint: string;
  settingsIdleAnimation: string;
  settingsIdleAnimationHint: string;
  settingsIdleAnimGentle: string;
  settingsIdleAnimHoverOnly: string;
  settingsIdleSleep: string;
  settingsIdleSleepHint: string;
  settingsIdleSleepOff: string;
  settingsIdleSleep5: string;
  settingsIdleSleep15: string;
  settingsLanguage: string;
  settingsLanguageHint: string;
  settingsSectionBehavior: string;
  settingsAlwaysOnTop: string;
  settingsAlwaysOnTopHint: string;
  settingsTopLevel: string;
  settingsTopLevelHint: string;
  settingsTopLevelFloating: string;
  settingsTopLevelScreenSaver: string;
  settingsTopLevelNormal: string;
  settingsGlobalShortcut: string;
  settingsGlobalShortcutHint: string;
  settingsBtnApply: string;
  settingsAutoLaunch: string;
  settingsAutoLaunchHint: string;
  settingsPreloadEngine: string;
  settingsPreloadEngineHint: string;
  settingsAutoCheckUpdates: string;
  settingsAutoCheckUpdatesHint: string;
  settingsOrbPosition: string;
  settingsOrbPositionHint: string;
  settingsBtnResetPosition: string;
  settingsSectionSession: string;
  settingsTargetUrl: string;
  settingsTargetUrlHint: string;
  settingsBtnSave: string;
  settingsBtnOpenDot: string;
  settingsBtnClearSession: string;
  settingsBtnCheckUpdates: string;
  settingsVersionLabel: (version: string) => string;
  settingsSectionAdvanced: string;
  settingsAdvancedDesc: string;
  settingsSelStart: string;
  settingsSelEnd: string;
  settingsSelMute: string;
  settingsSelInCall: string;
  settingsBtnSaveSelectors: string;
  settingsBtnDiagnose: string;
  settingsBtnCopyDiagnose: string;
  settingsDiagnosing: string;
  settingsToastDiagnoseCopied: string;
  settingsSectionAbout: string;
  settingsAboutDesc: string;
  settingsGithubProfile: string;
  settingsGithubRepo: string;
  settingsLicenseBtn: string;
  settingsLicenseTitle: string;
  settingsConfirmClearSession: string;
  settingsToastAvatarUpdated: string;
  settingsToastDefaultOrb: string;
  settingsToastShortcutUpdated: string;
  settingsToastPositionReset: string;
  settingsToastUrlSaved: string;
  settingsToastSessionCleared: string;
  settingsToastSelectorsSaved: string;
}

const EN: Translations = {
  appName: 'ChatGPT Dot Orb',
  orbAriaLabel: 'ChatGPT Dot Voice Call',
  statusReady: 'Ready — Click to call',
  statusConnecting: 'Connecting to Dot...',
  statusInCall: 'Call active',
  statusMuted: 'Muted',
  statusListening: 'Listening',
  statusDotSpeaking: 'Dot speaking',
  statusCallEnded: 'Call ended',
  statusCallCancelled: 'Connection cancelled',
  statusAuthRequired: 'Sign in to ChatGPT',
  statusVerificationRequired: 'Verification required',
  statusFallbackOpened: 'Call button not found — Dot window opened',
  statusVerifyTimeoutOpened: 'Could not confirm call — Dot window opened',
  statusSessionCleared: 'Session cleared — please sign in again',
  statusConnectionError: (d) => `Connection error: ${d}`,

  trayTooltipIdle: 'ChatGPT Dot Orb',
  trayTooltipConnecting: 'ChatGPT Dot Orb — Connecting...',
  trayTooltipInCall: 'ChatGPT Dot Orb — Call active',

  menuStartCall: 'Start Voice Call with Dot',
  menuEndCall: 'End Call',
  menuCancelConnecting: 'Cancel Connection',
  menuSignIn: 'Sign in to ChatGPT',
  menuMuteMic: 'Mute Microphone',
  menuUnmuteMic: 'Unmute Microphone',
  menuShowDotWindow: 'Open Dot Chat Window',
  menuHideDotWindow: 'Hide Dot Chat Window',
  menuShowOrb: 'Show Floating Orb',
  menuHideOrb: 'Hide Floating Orb',
  menuAlwaysOnTop: 'Always on Top',
  menuPickAvatar: 'Choose Custom GIF / Icon...',
  menuResetPosition: 'Reset Position',
  menuLanguage: 'Language',
  menuSettings: 'Settings...',
  menuCheckUpdates: 'Check for Updates...',
  menuAutoLaunch: 'Launch at Startup',
  menuQuit: 'Quit',

  hudAriaControls: 'Call Controls',
  hudLabelApp: 'ChatGPT Dot',
  hudConnecting: 'Connecting...',
  hudMuteTitle: 'Mute Microphone',
  hudUnmuteTitle: 'Unmute Microphone',
  hudChatTitle: 'Toggle Dot Chat Window',
  hudEndTitle: 'End Call',
  hudCancelTitle: 'Cancel Connection',

  dialogPickAvatarTitle: 'Choose Custom Orb Icon or GIF',
  dialogPickAvatarFilter: 'Images / Animations',

  updateChecking: 'Checking for updates...',
  updateUpToDateTitle: 'Up to Date',
  updateUpToDateMessage: (v) => `You are already running the latest version (v${v}).`,
  updateAvailableTitle: 'Update Available',
  updateAvailableMessage: (latest, current) =>
    `A new version (v${latest}) is available. You currently have v${current}.`,
  updateDownloadedTitle: 'Update Ready to Install',
  updateDownloadedMessage: (v) =>
    `Version v${v} has been downloaded. Restart now to apply the update?`,
  updateErrorTitle: 'Update Check Failed',
  updateErrorMessage: (r) => `Could not check for updates: ${r}`,
  updateBtnInstall: 'Download & Install',
  updateBtnOpenRelease: 'Download from GitHub',
  updateBtnRestartNow: 'Restart & Install',
  updateBtnLater: 'Later',

  settingsWindowTitle: 'ChatGPT Dot Orb — Settings',
  settingsSubtitle: 'Floating voice call orb & behavior preferences',
  settingsSaved: 'Saved',
  settingsSectionAppearance: 'Appearance',
  settingsOrbSize: 'Orb Size',
  settingsOrbSizeHint: 'Diameter of the floating desktop orb',
  settingsCustomAvatar: 'Custom Icon / GIF',
  settingsCustomAvatarHint: 'Use your own .gif, .webp, .png, or .svg animation',
  settingsBtnBrowse: 'Browse...',
  settingsBtnDefault: 'Default',
  settingsShowMiniHud: 'Show Mini HUD During Calls',
  settingsShowMiniHudHint: 'Compact bar with timer, mute, chat toggle, and hang-up',
  settingsMacDynamicIsland: 'Dynamic Island Mode (macOS)',
  settingsMacDynamicIslandHint: 'Open active call controls in a top-center notch island when clicking Dot',
  settingsIdleAnimation: 'Idle Orb Animation',
  settingsIdleAnimationHint: 'Choose between gentle living motion or lowest-CPU hover-only mode when idle',
  settingsIdleAnimGentle: 'Gentle — Living Orb (Default)',
  settingsIdleAnimHoverOnly: 'Hover & Calls Only (Lowest CPU)',
  settingsIdleSleep: 'Idle Memory Saver',
  settingsIdleSleepHint: 'Unload hidden ChatGPT Dot page after inactivity to free RAM (reloads on next click)',
  settingsIdleSleepOff: 'Off — Instant Calls (Default)',
  settingsIdleSleep5: 'After 5 minutes',
  settingsIdleSleep15: 'After 15 minutes',
  settingsLanguage: 'Language',
  settingsLanguageHint: 'Interface language (also available in the tray menu)',
  settingsSectionBehavior: 'Behavior & System',
  settingsAlwaysOnTop: 'Always on Top',
  settingsAlwaysOnTopHint: 'Keep the orb floating above other windows',
  settingsTopLevel: 'Always-on-Top Level',
  settingsTopLevelHint: 'Priority above taskbar and other windows',
  settingsTopLevelFloating: 'Floating (Recommended)',
  settingsTopLevelScreenSaver: 'Highest (Screen Saver)',
  settingsTopLevelNormal: 'Normal',
  settingsGlobalShortcut: 'Global Shortcut',
  settingsGlobalShortcutHint: 'Start or end a call from any app (e.g. CommandOrControl+Shift+D)',
  settingsBtnApply: 'Apply',
  settingsAutoLaunch: 'Launch at Startup',
  settingsAutoLaunchHint: 'Automatically start when you sign in to your computer',
  settingsPreloadEngine: 'Preload Dot in Background',
  settingsPreloadEngineHint: 'Keep ChatGPT Dot session warm for instant one-click calls',
  settingsAutoCheckUpdates: 'Check for Updates on Startup',
  settingsAutoCheckUpdatesHint: 'Notify when a new GitHub Release is published',
  settingsOrbPosition: 'Floating Orb Position',
  settingsOrbPositionHint: 'Move the orb back to the bottom-right corner of the primary display',
  settingsBtnResetPosition: 'Reset Position',
  settingsSectionSession: 'ChatGPT Dot Session & Updates',
  settingsTargetUrl: 'Target URL',
  settingsTargetUrlHint: 'Default: https://chatgpt.com/dots',
  settingsBtnSave: 'Save',
  settingsBtnOpenDot: 'Open Dot Window',
  settingsBtnClearSession: 'Clear Session (Sign Out)',
  settingsBtnCheckUpdates: 'Check for Updates',
  settingsVersionLabel: (v) => `Current version: v${v}`,
  settingsSectionAdvanced: 'Advanced: Custom DOM Selectors & Live Diagnostics',
  settingsAdvancedDesc:
    'If OpenAI updates the web UI and automatic button matching stops working, enter custom CSS selectors below. Leave blank to use built-in matching.',
  settingsSelStart: 'Start Call Selector (startCall)',
  settingsSelEnd: 'End Call Selector (endCall)',
  settingsSelMute: 'Mute Toggle Selector (toggleMute)',
  settingsSelInCall: 'Active Call Indicator Selector (inCallIndicator)',
  settingsBtnSaveSelectors: 'Save Selectors',
  settingsBtnDiagnose: 'Scan Live DOM',
  settingsBtnCopyDiagnose: 'Copy Output',
  settingsDiagnosing: 'Scanning live DOM...',
  settingsToastDiagnoseCopied: 'Diagnostics copied',
  settingsSectionAbout: 'About & License',
  settingsAboutDesc: 'Open-source floating desktop orb for ChatGPT Dot, built by @canyrtcn.',
  settingsGithubProfile: '@canyrtcn',
  settingsGithubRepo: 'Repository',
  settingsLicenseBtn: 'MIT License',
  settingsLicenseTitle: 'MIT License — Open Source Notice',
  settingsConfirmClearSession:
    'This will clear your ChatGPT session cookies and require signing in again. Continue?',
  settingsToastAvatarUpdated: 'Icon updated',
  settingsToastDefaultOrb: 'Restored default orb',
  settingsToastShortcutUpdated: 'Shortcut updated',
  settingsToastPositionReset: 'Position reset',
  settingsToastUrlSaved: 'URL saved',
  settingsToastSessionCleared: 'Session cleared',
  settingsToastSelectorsSaved: 'Selectors saved',
};

const TR: Translations = {
  appName: 'ChatGPT Dot Orb',
  orbAriaLabel: 'ChatGPT Dot Sesli Arama',
  statusReady: 'Hazır — Aramak için tıklayın',
  statusConnecting: 'Dot bağlanıyor...',
  statusInCall: 'Görüşme aktif',
  statusMuted: 'Sessizde',
  statusListening: 'Dinliyor',
  statusDotSpeaking: 'Dot konuşuyor',
  statusCallEnded: 'Görüşme sonlandırıldı',
  statusCallCancelled: 'Bağlantı iptal edildi',
  statusAuthRequired: 'ChatGPT girişi gerekli',
  statusVerificationRequired: 'Doğrulama gerekli',
  statusFallbackOpened: 'Arama butonu bulunamadı — Dot penceresi açıldı',
  statusVerifyTimeoutOpened: 'Arama doğrulanamadı — Dot penceresi açıldı',
  statusSessionCleared: 'Oturum sıfırlandı — yeniden giriş yapın',
  statusConnectionError: (d) => `Bağlantı hatası: ${d}`,

  trayTooltipIdle: 'ChatGPT Dot Orb',
  trayTooltipConnecting: 'ChatGPT Dot Orb — Bağlanıyor...',
  trayTooltipInCall: 'ChatGPT Dot Orb — Görüşme aktif',

  menuStartCall: 'Dot ile Sesli Arama Başlat',
  menuEndCall: 'Aramayı Sonlandır',
  menuCancelConnecting: 'Bağlantıyı İptal Et',
  menuSignIn: 'ChatGPT Hesabına Giriş Yap',
  menuMuteMic: 'Mikrofonu Sessize Al',
  menuUnmuteMic: 'Mikrofonu Aç',
  menuShowDotWindow: 'Dot Sohbet Penceresini Aç',
  menuHideDotWindow: 'Dot Sohbet Penceresini Gizle',
  menuShowOrb: 'Yüzen İkonu Göster',
  menuHideOrb: 'Yüzen İkonu Gizle',
  menuAlwaysOnTop: 'Her Zaman Üstte',
  menuPickAvatar: 'Özel GIF / İkon Seç...',
  menuResetPosition: 'Konumu Sıfırla',
  menuLanguage: 'Dil / Language',
  menuSettings: 'Ayarlar...',
  menuCheckUpdates: 'Güncellemeleri Denetle...',
  menuAutoLaunch: 'Bilgisayar Açılışında Başlat',
  menuQuit: 'Çıkış',

  hudAriaControls: 'Görüşme Kontrolleri',
  hudLabelApp: 'ChatGPT Dot',
  hudConnecting: 'Bağlanıyor...',
  hudMuteTitle: 'Mikrofonu Sessize Al',
  hudUnmuteTitle: 'Mikrofonu Aç',
  hudChatTitle: 'Dot Penceresini Aç / Gizle',
  hudEndTitle: 'Aramayı Sonlandır',
  hudCancelTitle: 'Bağlantıyı İptal Et',

  dialogPickAvatarTitle: 'Özel Orb İkonu veya GIF Seç',
  dialogPickAvatarFilter: 'Görsel / Animasyon',

  updateChecking: 'Güncellemeler denetleniyor...',
  updateUpToDateTitle: 'Güncel',
  updateUpToDateMessage: (v) => `Zaten en güncel sürümü kullanıyorsunuz (v${v}).`,
  updateAvailableTitle: 'Güncelleme Mevcut',
  updateAvailableMessage: (latest, current) =>
    `Yeni sürüm (v${latest}) yayınlandı. Mevcut sürümünüz: v${current}.`,
  updateDownloadedTitle: 'Güncelleme Yüklenmeye Hazır',
  updateDownloadedMessage: (v) =>
    `v${v} sürümü indirildi. Güncellemeyi uygulamak için şimdi yeniden başlatılsın mı?`,
  updateErrorTitle: 'Güncelleme Denetlenemedi',
  updateErrorMessage: (r) => `Güncelleme kontrolü başarısız: ${r}`,
  updateBtnInstall: 'İndir ve Yükle',
  updateBtnOpenRelease: "GitHub'dan İndir",
  updateBtnRestartNow: 'Yeniden Başlat ve Yükle',
  updateBtnLater: 'Sonra',

  settingsWindowTitle: 'ChatGPT Dot Orb — Ayarlar',
  settingsSubtitle: 'Yüzen sesli arama ikonu ve davranış ayarları',
  settingsSaved: 'Kaydedildi',
  settingsSectionAppearance: 'Görünüm',
  settingsOrbSize: 'Orb Boyutu',
  settingsOrbSizeHint: 'Masaüstündeki yüzen kürenin çapı',
  settingsCustomAvatar: 'Özel İkon / GIF',
  settingsCustomAvatarHint: 'Kendi .gif, .webp, .png veya .svg animasyonunuzu kullanın',
  settingsBtnBrowse: 'Seç...',
  settingsBtnDefault: 'Varsayılan',
  settingsShowMiniHud: 'Arama Sırasında Mini HUD Göster',
  settingsShowMiniHudHint: 'Bağlanırken ve görüşmede sessize alma, süre ve kapatma çubuğu',
  settingsMacDynamicIsland: 'Dinamik Ada Modu (macOS)',
  settingsMacDynamicIslandHint: "Dot'a tıklandığında arama kontrollerini ekranın üst çentik alanında açar",
  settingsIdleAnimation: 'Boşta Küre Animasyonu',
  settingsIdleAnimationHint: 'Boşta hafif canlı hareket veya en düşük CPU için yalnızca fare üzerindeyken animasyon',
  settingsIdleAnimGentle: 'Yumuşak — Canlı Küre (Varsayılan)',
  settingsIdleAnimHoverOnly: 'Sadece Fare Üzerinde ve Aramada (En Düşük CPU)',
  settingsIdleSleep: 'Boşta Bellek Tasarrufu',
  settingsIdleSleepHint: 'Hareketsiz kalınca gizli Dot sayfasını uyutup RAM boşaltır (sonraki tıkta yeniden yükler)',
  settingsIdleSleepOff: 'Kapalı — Anında Arama (Varsayılan)',
  settingsIdleSleep5: '5 dakika sonra',
  settingsIdleSleep15: '15 dakika sonra',
  settingsLanguage: 'Dil',
  settingsLanguageHint: 'Arayüz dili (sistem tepsisi menüsünden de değiştirilebilir)',
  settingsSectionBehavior: 'Davranış ve Sistem',
  settingsAlwaysOnTop: 'Her Zaman Üstte',
  settingsAlwaysOnTopHint: 'İkonu diğer pencerelerin üzerinde sabit tutar',
  settingsTopLevel: 'Üstte Kalma Seviyesi',
  settingsTopLevelHint: 'Görev çubuğu ve diğer pencereler üzerindeki öncelik',
  settingsTopLevelFloating: 'Yüzen (Önerilen)',
  settingsTopLevelScreenSaver: 'En Üst (Screen Saver)',
  settingsTopLevelNormal: 'Normal',
  settingsGlobalShortcut: 'Global Klavye Kısayolu',
  settingsGlobalShortcutHint: 'Herhangi bir uygulamadayken arama başlat/sonlandır (ör. CommandOrControl+Shift+D)',
  settingsBtnApply: 'Uygula',
  settingsAutoLaunch: 'Bilgisayar Açılışında Başlat',
  settingsAutoLaunchHint: 'Oturum açıldığında uygulama otomatik başlatılır',
  settingsPreloadEngine: 'Arka Planda Önceden Hazırla',
  settingsPreloadEngineHint: 'Tek tıkla anında arama için açılışta Dot oturumunu hazırlar',
  settingsAutoCheckUpdates: 'Açılışta Güncellemeleri Denetle',
  settingsAutoCheckUpdatesHint: 'Yeni bir GitHub Release yayınlandığında bildirir',
  settingsOrbPosition: 'Yüzen İkon Konumu',
  settingsOrbPositionHint: 'İkonu ana ekranın sağ alt köşesine sıfırlar',
  settingsBtnResetPosition: 'Konumu Sıfırla',
  settingsSectionSession: 'ChatGPT Dot Oturumu ve Güncellemeler',
  settingsTargetUrl: 'Hedef Adres',
  settingsTargetUrlHint: 'Varsayılan: https://chatgpt.com/dots',
  settingsBtnSave: 'Kaydet',
  settingsBtnOpenDot: 'Dot Penceresini Aç',
  settingsBtnClearSession: 'Oturumu Sıfırla (Çıkış Yap)',
  settingsBtnCheckUpdates: 'Güncellemeleri Denetle',
  settingsVersionLabel: (v) => `Mevcut sürüm: v${v}`,
  settingsSectionAdvanced: 'Gelişmiş: Özel DOM Seçicileri ve Canlı Tanılama',
  settingsAdvancedDesc:
    'OpenAI arayüzü değişirse ve otomatik buton bulma çalışmazsa buraya özel CSS seçicileri girebilirsiniz. Boş bırakılırsa yerleşik akıllı eşleştirme kullanılır.',
  settingsSelStart: 'Arama Başlatma Seçicisi (startCall)',
  settingsSelEnd: 'Arama Sonlandırma Seçicisi (endCall)',
  settingsSelMute: 'Sessize Alma Seçicisi (toggleMute)',
  settingsSelInCall: 'Aktif Arama Göstergesi (inCallIndicator)',
  settingsBtnSaveSelectors: 'Seçicileri Kaydet',
  settingsBtnDiagnose: 'Canlı DOM Durumunu Tara',
  settingsBtnCopyDiagnose: 'Çıktıyı Kopyala',
  settingsDiagnosing: 'Canlı DOM taranıyor...',
  settingsToastDiagnoseCopied: 'Tanılama kopyalandı',
  settingsSectionAbout: 'Hakkında ve Lisans',
  settingsAboutDesc: 'ChatGPT Dot için @canyrtcn tarafından geliştirilen açık kaynaklı yüzen masaüstü uygulaması.',
  settingsGithubProfile: '@canyrtcn',
  settingsGithubRepo: 'GitHub Reposu',
  settingsLicenseBtn: 'MIT Lisansı',
  settingsLicenseTitle: 'MIT Lisansı — Açık Kaynak Bildirimi',
  settingsConfirmClearSession:
    'ChatGPT oturum çerezleri temizlenecek ve yeniden giriş yapmanız gerekecek. Devam edilsin mi?',
  settingsToastAvatarUpdated: 'İkon güncellendi',
  settingsToastDefaultOrb: 'Varsayılan küreye dönüldü',
  settingsToastShortcutUpdated: 'Kısayol güncellendi',
  settingsToastPositionReset: 'Konum sıfırlandı',
  settingsToastUrlSaved: 'Adres kaydedildi',
  settingsToastSessionCleared: 'Oturum sıfırlandı',
  settingsToastSelectorsSaved: 'Seçiciler kaydedildi',
};

const ZH: Translations = {
  appName: 'ChatGPT Dot Orb',
  orbAriaLabel: 'ChatGPT Dot 语音通话',
  statusReady: '就绪 — 点击开始通话',
  statusConnecting: '正在连接 Dot...',
  statusInCall: '通话中',
  statusMuted: '已静音',
  statusListening: '正在聆听',
  statusDotSpeaking: 'Dot 正在说话',
  statusCallEnded: '通话已结束',
  statusCallCancelled: '已取消连接',
  statusAuthRequired: '请登录 ChatGPT',
  statusVerificationRequired: '需要安全验证',
  statusFallbackOpened: '未找到通话按钮 — 已打开 Dot 窗口',
  statusVerifyTimeoutOpened: '无法确认通话 — 已打开 Dot 窗口',
  statusSessionCleared: '会话已清除 — 请重新登录',
  statusConnectionError: (d) => `连接错误: ${d}`,

  trayTooltipIdle: 'ChatGPT Dot Orb',
  trayTooltipConnecting: 'ChatGPT Dot Orb — 正在连接...',
  trayTooltipInCall: 'ChatGPT Dot Orb — 通话中',

  menuStartCall: '与 Dot 开始语音通话',
  menuEndCall: '结束通话',
  menuCancelConnecting: '取消连接',
  menuSignIn: '登录 ChatGPT',
  menuMuteMic: '静音麦克风',
  menuUnmuteMic: '取消静音',
  menuShowDotWindow: '打开 Dot 聊天窗口',
  menuHideDotWindow: '隐藏 Dot 聊天窗口',
  menuShowOrb: '显示悬浮球',
  menuHideOrb: '隐藏悬浮球',
  menuAlwaysOnTop: '始终置顶',
  menuPickAvatar: '选择自定义 GIF / 图标...',
  menuResetPosition: '重置位置',
  menuLanguage: '语言 / Language',
  menuSettings: '设置...',
  menuCheckUpdates: '检查更新...',
  menuAutoLaunch: '开机自动启动',
  menuQuit: '退出',

  hudAriaControls: '通话控制',
  hudLabelApp: 'ChatGPT Dot',
  hudConnecting: '连接中...',
  hudMuteTitle: '静音麦克风',
  hudUnmuteTitle: '取消静音',
  hudChatTitle: '打开 / 隐藏 Dot 窗口',
  hudEndTitle: '结束通话',
  hudCancelTitle: '取消连接',

  dialogPickAvatarTitle: '选择自定义悬浮球图标或 GIF',
  dialogPickAvatarFilter: '图像 / 动图',

  updateChecking: '正在检查更新...',
  updateUpToDateTitle: '已是最新版本',
  updateUpToDateMessage: (v) => `您正在使用最新版本 (v${v})。`,
  updateAvailableTitle: '发现新版本',
  updateAvailableMessage: (latest, current) =>
    `新版本 (v${latest}) 已发布，当前版本为 v${current}。`,
  updateDownloadedTitle: '更新已准备就绪',
  updateDownloadedMessage: (v) =>
    `已下载 v${v}。是否立即重启并安装更新？`,
  updateErrorTitle: '检查更新失败',
  updateErrorMessage: (r) => `无法检查更新: ${r}`,
  updateBtnInstall: '下载并安装',
  updateBtnOpenRelease: '前往 GitHub 下载',
  updateBtnRestartNow: '立即重启并安装',
  updateBtnLater: '稍后',

  settingsWindowTitle: 'ChatGPT Dot Orb — 设置',
  settingsSubtitle: '桌面悬浮语音球与行为偏好设置',
  settingsSaved: '已保存',
  settingsSectionAppearance: '外观',
  settingsOrbSize: '悬浮球大小',
  settingsOrbSizeHint: '桌面悬浮球的直径',
  settingsCustomAvatar: '自定义图标 / GIF',
  settingsCustomAvatarHint: '使用您自己的 .gif、.webp、.png 或 .svg 动画',
  settingsBtnBrowse: '浏览...',
  settingsBtnDefault: '默认',
  settingsShowMiniHud: '通话时显示迷你控制栏',
  settingsShowMiniHudHint: '显示通话时长、静音、聊天窗口和挂断按钮',
  settingsMacDynamicIsland: '灵动岛模式 (macOS)',
  settingsMacDynamicIslandHint: '点击 Dot 时在屏幕顶部刘海区域以灵动岛形式展开通话控制',
  settingsIdleAnimation: '空闲悬浮球动画',
  settingsIdleAnimationHint: '空闲时选择柔和微动，或仅在悬停和通话时开启动画以降低 CPU 占用',
  settingsIdleAnimGentle: '柔和微动（默认）',
  settingsIdleAnimHoverOnly: '仅悬停与通话时（最低 CPU）',
  settingsIdleSleep: '空闲内存节省',
  settingsIdleSleepHint: '无操作一段时间后休眠隐藏的 Dot 页面以释放内存（下次点击自动唤醒）',
  settingsIdleSleepOff: '关闭 — 一键秒连（默认）',
  settingsIdleSleep5: '5 分钟后',
  settingsIdleSleep15: '15 分钟后',
  settingsLanguage: '语言',
  settingsLanguageHint: '界面语言（也可在系统托盘菜单中切换）',
  settingsSectionBehavior: '行为与系统',
  settingsAlwaysOnTop: '始终置顶',
  settingsAlwaysOnTopHint: '让悬浮球保持在其他窗口上方',
  settingsTopLevel: '置顶层级',
  settingsTopLevelHint: '在任务栏和其他窗口之上的显示优先级',
  settingsTopLevelFloating: '悬浮（推荐）',
  settingsTopLevelScreenSaver: '最高层级 (Screen Saver)',
  settingsTopLevelNormal: '普通',
  settingsGlobalShortcut: '全局快捷键',
  settingsGlobalShortcutHint: '在任意应用中开始或结束通话（例如 CommandOrControl+Shift+D）',
  settingsBtnApply: '应用',
  settingsAutoLaunch: '开机自动启动',
  settingsAutoLaunchHint: '登录系统时自动运行',
  settingsPreloadEngine: '后台预加载 Dot',
  settingsPreloadEngineHint: '保持 ChatGPT Dot 会话就绪，实现一键秒连',
  settingsAutoCheckUpdates: '启动时检查更新',
  settingsAutoCheckUpdatesHint: '发布新的 GitHub Release 时提醒您',
  settingsOrbPosition: '悬浮球位置',
  settingsOrbPositionHint: '将悬浮球重置到主屏幕右下角',
  settingsBtnResetPosition: '重置位置',
  settingsSectionSession: 'ChatGPT Dot 会话与更新',
  settingsTargetUrl: '目标网址',
  settingsTargetUrlHint: '默认: https://chatgpt.com/dots',
  settingsBtnSave: '保存',
  settingsBtnOpenDot: '打开 Dot 窗口',
  settingsBtnClearSession: '清除会话（退出登录）',
  settingsBtnCheckUpdates: '检查更新',
  settingsVersionLabel: (v) => `当前版本: v${v}`,
  settingsSectionAdvanced: '高级：自定义 DOM 选择器与实时诊断',
  settingsAdvancedDesc:
    '如果 OpenAI 更改了网页界面导致自动查找按钮失效，可在此输入自定义 CSS 选择器；留空则使用内置智能匹配。',
  settingsSelStart: '开始通话选择器 (startCall)',
  settingsSelEnd: '结束通话选择器 (endCall)',
  settingsSelMute: '静音切换选择器 (toggleMute)',
  settingsSelInCall: '通话中状态选择器 (inCallIndicator)',
  settingsBtnSaveSelectors: '保存选择器',
  settingsBtnDiagnose: '扫描实时 DOM',
  settingsBtnCopyDiagnose: '复制结果',
  settingsDiagnosing: '正在扫描实时 DOM...',
  settingsToastDiagnoseCopied: '诊断信息已复制',
  settingsSectionAbout: '关于与许可证',
  settingsAboutDesc: '由 @canyrtcn 开发的 ChatGPT Dot 开源桌面悬浮球应用。',
  settingsGithubProfile: '@canyrtcn',
  settingsGithubRepo: '项目仓库',
  settingsLicenseBtn: 'MIT 许可证',
  settingsLicenseTitle: 'MIT 许可证 — 开源声明',
  settingsConfirmClearSession: '这将清除您的 ChatGPT 登录会话，需要重新登录。是否继续？',
  settingsToastAvatarUpdated: '图标已更新',
  settingsToastDefaultOrb: '已恢复默认悬浮球',
  settingsToastShortcutUpdated: '快捷键已更新',
  settingsToastPositionReset: '位置已重置',
  settingsToastUrlSaved: '网址已保存',
  settingsToastSessionCleared: '会话已清除',
  settingsToastSelectorsSaved: '选择器已保存',
};

const ES: Translations = {
  appName: 'ChatGPT Dot Orb',
  orbAriaLabel: 'Llamada de voz con ChatGPT Dot',
  statusReady: 'Listo — Haz clic para llamar',
  statusConnecting: 'Conectando con Dot...',
  statusInCall: 'Llamada activa',
  statusMuted: 'Silenciado',
  statusListening: 'Escuchando',
  statusDotSpeaking: 'Dot hablando',
  statusCallEnded: 'Llamada finalizada',
  statusCallCancelled: 'Conexión cancelada',
  statusAuthRequired: 'Inicia sesión en ChatGPT',
  statusVerificationRequired: 'Verificación requerida',
  statusFallbackOpened: 'Botón no encontrado — Ventana de Dot abierta',
  statusVerifyTimeoutOpened: 'No se pudo confirmar la llamada — Ventana de Dot abierta',
  statusSessionCleared: 'Sesión borrada — inicia sesión de nuevo',
  statusConnectionError: (d) => `Error de conexión: ${d}`,

  trayTooltipIdle: 'ChatGPT Dot Orb',
  trayTooltipConnecting: 'ChatGPT Dot Orb — Conectando...',
  trayTooltipInCall: 'ChatGPT Dot Orb — Llamada activa',

  menuStartCall: 'Iniciar llamada de voz con Dot',
  menuEndCall: 'Finalizar llamada',
  menuCancelConnecting: 'Cancelar conexión',
  menuSignIn: 'Iniciar sesión en ChatGPT',
  menuMuteMic: 'Silenciar micrófono',
  menuUnmuteMic: 'Activar micrófono',
  menuShowDotWindow: 'Abrir ventana de Dot',
  menuHideDotWindow: 'Ocultar ventana de Dot',
  menuShowOrb: 'Mostrar orbe flotante',
  menuHideOrb: 'Ocultar orbe flotante',
  menuAlwaysOnTop: 'Siempre visible',
  menuPickAvatar: 'Elegir GIF / icono personalizado...',
  menuResetPosition: 'Restablecer posición',
  menuLanguage: 'Idioma / Language',
  menuSettings: 'Configuración...',
  menuCheckUpdates: 'Buscar actualizaciones...',
  menuAutoLaunch: 'Iniciar al arrancar',
  menuQuit: 'Salir',

  hudAriaControls: 'Controles de llamada',
  hudLabelApp: 'ChatGPT Dot',
  hudConnecting: 'Conectando...',
  hudMuteTitle: 'Silenciar micrófono',
  hudUnmuteTitle: 'Activar micrófono',
  hudChatTitle: 'Mostrar / ocultar ventana de Dot',
  hudEndTitle: 'Finalizar llamada',
  hudCancelTitle: 'Cancelar conexión',

  dialogPickAvatarTitle: 'Elegir icono o GIF personalizado',
  dialogPickAvatarFilter: 'Imágenes / Animaciones',

  updateChecking: 'Buscando actualizaciones...',
  updateUpToDateTitle: 'Actualizado',
  updateUpToDateMessage: (v) => `Ya tienes la última versión (v${v}).`,
  updateAvailableTitle: 'Actualización disponible',
  updateAvailableMessage: (latest, current) =>
    `Hay una nueva versión (v${latest}) disponible. Tu versión actual es v${current}.`,
  updateDownloadedTitle: 'Actualización lista',
  updateDownloadedMessage: (v) =>
    `La versión v${v} se descargó. ¿Reiniciar ahora para instalarla?`,
  updateErrorTitle: 'Error al buscar actualizaciones',
  updateErrorMessage: (r) => `No se pudieron buscar actualizaciones: ${r}`,
  updateBtnInstall: 'Descargar e instalar',
  updateBtnOpenRelease: 'Descargar desde GitHub',
  updateBtnRestartNow: 'Reiniciar e instalar',
  updateBtnLater: 'Más tarde',

  settingsWindowTitle: 'ChatGPT Dot Orb — Configuración',
  settingsSubtitle: 'Preferencias del orbe flotante de llamadas de voz',
  settingsSaved: 'Guardado',
  settingsSectionAppearance: 'Apariencia',
  settingsOrbSize: 'Tamaño del orbe',
  settingsOrbSizeHint: 'Diámetro del orbe flotante en el escritorio',
  settingsCustomAvatar: 'Icono / GIF personalizado',
  settingsCustomAvatarHint: 'Usa tu propia animación .gif, .webp, .png o .svg',
  settingsBtnBrowse: 'Elegir...',
  settingsBtnDefault: 'Predeterminado',
  settingsShowMiniHud: 'Mostrar Mini HUD durante llamadas',
  settingsShowMiniHudHint: 'Barra compacta con tiempo, silencio, chat y colgar',
  settingsMacDynamicIsland: 'Modo Dynamic Island (macOS)',
  settingsMacDynamicIslandHint: 'Abre los controles de llamada en la isla superior del notch al pulsar Dot',
  settingsIdleAnimation: 'Animación del orbe en reposo',
  settingsIdleAnimationHint: 'Elige movimiento suave continuo o animación solo al pasar el ratón para mínimo CPU',
  settingsIdleAnimGentle: 'Suave — Orbe vivo (Predeterminado)',
  settingsIdleAnimHoverOnly: 'Solo al pasar el ratón y en llamada (Mínimo CPU)',
  settingsIdleSleep: 'Ahorro de memoria en reposo',
  settingsIdleSleepHint: 'Suspende la página oculta de Dot tras inactividad para liberar RAM',
  settingsIdleSleepOff: 'Desactivado — Llamada instantánea (Predeterminado)',
  settingsIdleSleep5: 'Tras 5 minutos',
  settingsIdleSleep15: 'Tras 15 minutos',
  settingsLanguage: 'Idioma',
  settingsLanguageHint: 'Idioma de la interfaz (también disponible en la bandeja)',
  settingsSectionBehavior: 'Comportamiento y sistema',
  settingsAlwaysOnTop: 'Siempre visible',
  settingsAlwaysOnTopHint: 'Mantiene el orbe encima de otras ventanas',
  settingsTopLevel: 'Nivel de superposición',
  settingsTopLevelHint: 'Prioridad sobre la barra de tareas y otras ventanas',
  settingsTopLevelFloating: 'Flotante (Recomendado)',
  settingsTopLevelScreenSaver: 'Máximo (Screen Saver)',
  settingsTopLevelNormal: 'Normal',
  settingsGlobalShortcut: 'Atajo global',
  settingsGlobalShortcutHint: 'Inicia o finaliza una llamada desde cualquier app (ej. CommandOrControl+Shift+D)',
  settingsBtnApply: 'Aplicar',
  settingsAutoLaunch: 'Iniciar al arrancar',
  settingsAutoLaunchHint: 'Se inicia automáticamente al iniciar sesión',
  settingsPreloadEngine: 'Precargar Dot en segundo plano',
  settingsPreloadEngineHint: 'Mantiene la sesión lista para llamadas instantáneas con un clic',
  settingsAutoCheckUpdates: 'Buscar actualizaciones al iniciar',
  settingsAutoCheckUpdatesHint: 'Avisa cuando haya un nuevo lanzamiento en GitHub',
  settingsOrbPosition: 'Posición del orbe',
  settingsOrbPositionHint: 'Devuelve el orbe a la esquina inferior derecha',
  settingsBtnResetPosition: 'Restablecer posición',
  settingsSectionSession: 'Sesión de ChatGPT Dot y actualizaciones',
  settingsTargetUrl: 'URL de destino',
  settingsTargetUrlHint: 'Predeterminado: https://chatgpt.com/dots',
  settingsBtnSave: 'Guardar',
  settingsBtnOpenDot: 'Abrir ventana de Dot',
  settingsBtnClearSession: 'Borrar sesión (Cerrar sesión)',
  settingsBtnCheckUpdates: 'Buscar actualizaciones',
  settingsVersionLabel: (v) => `Versión actual: v${v}`,
  settingsSectionAdvanced: 'Avanzado: Selectores DOM personalizados y diagnóstico',
  settingsAdvancedDesc:
    'Si OpenAI cambia la interfaz web, puedes introducir selectores CSS personalizados aquí. Déjalo vacío para usar la detección inteligente.',
  settingsSelStart: 'Selector de inicio de llamada (startCall)',
  settingsSelEnd: 'Selector de fin de llamada (endCall)',
  settingsSelMute: 'Selector de silencio (toggleMute)',
  settingsSelInCall: 'Indicador de llamada activa (inCallIndicator)',
  settingsBtnSaveSelectors: 'Guardar selectores',
  settingsBtnDiagnose: 'Escanear DOM en vivo',
  settingsBtnCopyDiagnose: 'Copiar resultado',
  settingsDiagnosing: 'Escaneando DOM...',
  settingsToastDiagnoseCopied: 'Diagnóstico copiado',
  settingsSectionAbout: 'Acerca de y licencia',
  settingsAboutDesc: 'Orbe flotante de código abierto para ChatGPT Dot, creado por @canyrtcn.',
  settingsGithubProfile: '@canyrtcn',
  settingsGithubRepo: 'Repositorio',
  settingsLicenseBtn: 'Licencia MIT',
  settingsLicenseTitle: 'Licencia MIT — Aviso de código abierto',
  settingsConfirmClearSession:
    'Esto borrará las cookies de sesión de ChatGPT y tendrás que iniciar sesión de nuevo. ¿Continuar?',
  settingsToastAvatarUpdated: 'Icono actualizado',
  settingsToastDefaultOrb: 'Orbe predeterminado restaurado',
  settingsToastShortcutUpdated: 'Atajo actualizado',
  settingsToastPositionReset: 'Posición restablecida',
  settingsToastUrlSaved: 'URL guardada',
  settingsToastSessionCleared: 'Sesión borrada',
  settingsToastSelectorsSaved: 'Selectores guardados',
};

const FR: Translations = {
  appName: 'ChatGPT Dot Orb',
  orbAriaLabel: 'Appel vocal ChatGPT Dot',
  statusReady: 'Prêt — Cliquez pour appeler',
  statusConnecting: 'Connexion à Dot...',
  statusInCall: 'Appel en cours',
  statusMuted: 'Micro coupé',
  statusListening: 'À l’écoute',
  statusDotSpeaking: 'Dot parle',
  statusCallEnded: 'Appel terminé',
  statusCallCancelled: 'Connexion annulée',
  statusAuthRequired: 'Connexion à ChatGPT requise',
  statusVerificationRequired: 'Vérification requise',
  statusFallbackOpened: 'Bouton introuvable — Fenêtre Dot ouverte',
  statusVerifyTimeoutOpened: 'Appel non confirmé — Fenêtre Dot ouverte',
  statusSessionCleared: 'Session effacée — veuillez vous reconnecter',
  statusConnectionError: (d) => `Erreur de connexion : ${d}`,

  trayTooltipIdle: 'ChatGPT Dot Orb',
  trayTooltipConnecting: 'ChatGPT Dot Orb — Connexion...',
  trayTooltipInCall: 'ChatGPT Dot Orb — Appel en cours',

  menuStartCall: 'Démarrer un appel vocal avec Dot',
  menuEndCall: 'Terminer l’appel',
  menuCancelConnecting: 'Annuler la connexion',
  menuSignIn: 'Se connecter à ChatGPT',
  menuMuteMic: 'Couper le micro',
  menuUnmuteMic: 'Réactiver le micro',
  menuShowDotWindow: 'Ouvrir la fenêtre Dot',
  menuHideDotWindow: 'Masquer la fenêtre Dot',
  menuShowOrb: 'Afficher l’orbe flottant',
  menuHideOrb: 'Masquer l’orbe flottant',
  menuAlwaysOnTop: 'Toujours au premier plan',
  menuPickAvatar: 'Choisir un GIF / icône...',
  menuResetPosition: 'Réinitialiser la position',
  menuLanguage: 'Langue / Language',
  menuSettings: 'Paramètres...',
  menuCheckUpdates: 'Rechercher des mises à jour...',
  menuAutoLaunch: 'Lancer au démarrage',
  menuQuit: 'Quitter',

  hudAriaControls: 'Contrôles d’appel',
  hudLabelApp: 'ChatGPT Dot',
  hudConnecting: 'Connexion...',
  hudMuteTitle: 'Couper le micro',
  hudUnmuteTitle: 'Réactiver le micro',
  hudChatTitle: 'Afficher / masquer la fenêtre Dot',
  hudEndTitle: 'Terminer l’appel',
  hudCancelTitle: 'Annuler la connexion',

  dialogPickAvatarTitle: 'Choisir une icône ou un GIF personnalisé',
  dialogPickAvatarFilter: 'Images / Animations',

  updateChecking: 'Recherche de mises à jour...',
  updateUpToDateTitle: 'À jour',
  updateUpToDateMessage: (v) => `Vous utilisez déjà la dernière version (v${v}).`,
  updateAvailableTitle: 'Mise à jour disponible',
  updateAvailableMessage: (latest, current) =>
    `Une nouvelle version (v${latest}) est disponible. Version actuelle : v${current}.`,
  updateDownloadedTitle: 'Mise à jour prête',
  updateDownloadedMessage: (v) =>
    `La version v${v} a été téléchargée. Redémarrer maintenant pour l’installer ?`,
  updateErrorTitle: 'Échec de la vérification',
  updateErrorMessage: (r) => `Impossible de vérifier les mises à jour : ${r}`,
  updateBtnInstall: 'Télécharger et installer',
  updateBtnOpenRelease: 'Télécharger sur GitHub',
  updateBtnRestartNow: 'Redémarrer et installer',
  updateBtnLater: 'Plus tard',

  settingsWindowTitle: 'ChatGPT Dot Orb — Paramètres',
  settingsSubtitle: 'Préférences de l’orbe vocal flottant',
  settingsSaved: 'Enregistré',
  settingsSectionAppearance: 'Apparence',
  settingsOrbSize: 'Taille de l’orbe',
  settingsOrbSizeHint: 'Diamètre de l’orbe flottant sur le bureau',
  settingsCustomAvatar: 'Icône / GIF personnalisé',
  settingsCustomAvatarHint: 'Utilisez votre propre animation .gif, .webp, .png ou .svg',
  settingsBtnBrowse: 'Choisir...',
  settingsBtnDefault: 'Par défaut',
  settingsShowMiniHud: 'Afficher le Mini HUD en appel',
  settingsShowMiniHudHint: 'Barre compacte avec durée, micro, fenêtre Dot et raccrocher',
  settingsMacDynamicIsland: 'Mode Dynamic Island (macOS)',
  settingsMacDynamicIslandHint: 'Ouvre les contrôles d’appel dans l’îlot supérieur de l’encoche en cliquant sur Dot',
  settingsIdleAnimation: 'Animation de l’orbe au repos',
  settingsIdleAnimationHint: 'Mouvement doux continu ou animation au survol et en appel pour un CPU minimal',
  settingsIdleAnimGentle: 'Douce — Orbe vivant (Par défaut)',
  settingsIdleAnimHoverOnly: 'Au survol et en appel uniquement (CPU minimal)',
  settingsIdleSleep: 'Économie de mémoire au repos',
  settingsIdleSleepHint: 'Met en veille la page Dot masquée après inactivité pour libérer de la RAM',
  settingsIdleSleepOff: 'Désactivé — Appel instantané (Par défaut)',
  settingsIdleSleep5: 'Après 5 minutes',
  settingsIdleSleep15: 'Après 15 minutes',
  settingsLanguage: 'Langue',
  settingsLanguageHint: 'Langue de l’interface (aussi accessible via la barre système)',
  settingsSectionBehavior: 'Comportement et système',
  settingsAlwaysOnTop: 'Toujours au premier plan',
  settingsAlwaysOnTopHint: 'Maintient l’orbe au-dessus des autres fenêtres',
  settingsTopLevel: 'Niveau de priorité',
  settingsTopLevelHint: 'Priorité au-dessus de la barre des tâches',
  settingsTopLevelFloating: 'Flottant (Recommandé)',
  settingsTopLevelScreenSaver: 'Maximum (Screen Saver)',
  settingsTopLevelNormal: 'Normal',
  settingsGlobalShortcut: 'Raccourci global',
  settingsGlobalShortcutHint: 'Lancer ou terminer un appel partout (ex. CommandOrControl+Shift+D)',
  settingsBtnApply: 'Appliquer',
  settingsAutoLaunch: 'Lancer au démarrage',
  settingsAutoLaunchHint: 'Démarre automatiquement à l’ouverture de session',
  settingsPreloadEngine: 'Précharger Dot en arrière-plan',
  settingsPreloadEngineHint: 'Garde la session prête pour des appels instantanés en un clic',
  settingsAutoCheckUpdates: 'Vérifier les mises à jour au démarrage',
  settingsAutoCheckUpdatesHint: 'Notifie lorsqu’une nouvelle version GitHub est publiée',
  settingsOrbPosition: 'Position de l’orbe',
  settingsOrbPositionHint: 'Replace l’orbe en bas à droite de l’écran principal',
  settingsBtnResetPosition: 'Réinitialiser la position',
  settingsSectionSession: 'Session ChatGPT Dot et mises à jour',
  settingsTargetUrl: 'URL cible',
  settingsTargetUrlHint: 'Par défaut : https://chatgpt.com/dots',
  settingsBtnSave: 'Enregistrer',
  settingsBtnOpenDot: 'Ouvrir la fenêtre Dot',
  settingsBtnClearSession: 'Effacer la session (Déconnexion)',
  settingsBtnCheckUpdates: 'Rechercher des mises à jour',
  settingsVersionLabel: (v) => `Version actuelle : v${v}`,
  settingsSectionAdvanced: 'Avancé : Sélecteurs DOM et diagnostic en direct',
  settingsAdvancedDesc:
    'Si l’interface OpenAI change, saisissez ici vos sélecteurs CSS personnalisés. Laissez vide pour la détection automatique.',
  settingsSelStart: 'Sélecteur d’appel (startCall)',
  settingsSelEnd: 'Sélecteur de fin d’appel (endCall)',
  settingsSelMute: 'Sélecteur de coupure micro (toggleMute)',
  settingsSelInCall: 'Indicateur d’appel actif (inCallIndicator)',
  settingsBtnSaveSelectors: 'Enregistrer les sélecteurs',
  settingsBtnDiagnose: 'Analyser le DOM en direct',
  settingsBtnCopyDiagnose: 'Copier le résultat',
  settingsDiagnosing: 'Analyse du DOM en cours...',
  settingsToastDiagnoseCopied: 'Diagnostic copié',
  settingsSectionAbout: 'À propos et licence',
  settingsAboutDesc: 'Orbe flottant open source pour ChatGPT Dot, créé par @canyrtcn.',
  settingsGithubProfile: '@canyrtcn',
  settingsGithubRepo: 'Dépôt GitHub',
  settingsLicenseBtn: 'Licence MIT',
  settingsLicenseTitle: 'Licence MIT — Mention open source',
  settingsConfirmClearSession:
    'Cela effacera les cookies de session ChatGPT et nécessitera une nouvelle connexion. Continuer ?',
  settingsToastAvatarUpdated: 'Icône mise à jour',
  settingsToastDefaultOrb: 'Orbe par défaut restauré',
  settingsToastShortcutUpdated: 'Raccourci mis à jour',
  settingsToastPositionReset: 'Position réinitialisée',
  settingsToastUrlSaved: 'URL enregistrée',
  settingsToastSessionCleared: 'Session effacée',
  settingsToastSelectorsSaved: 'Sélecteurs enregistrés',
};

const DICTIONARIES: Record<AppLanguage, Translations> = {
  en: EN,
  tr: TR,
  zh: ZH,
  es: ES,
  fr: FR,
};

export function isSupportedLanguage(value: unknown): value is AppLanguage {
  return (
    value === 'en' ||
    value === 'tr' ||
    value === 'zh' ||
    value === 'es' ||
    value === 'fr'
  );
}

export function getTranslations(lang: AppLanguage): Translations {
  return DICTIONARIES[lang] ?? EN;
}
