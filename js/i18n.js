// English and Roman Urdu copy. Keys match data-t attributes in index.html.

const S = {
  en: {
    tagline: 'Open a window on your wall.',
    sub: 'Put any clip inside a real window or frame in your room, then shoot your next reel right there.',
    pick: 'Pick a clip to start',
    gallery: 'From gallery',
    galleryHint: 'Your video',
    privacy: 'No account needed. Your clips stay on this phone.',
    stepAim: 'Aim', stepFit: 'Fit', stepCheck: 'Lock', stepRec: 'Record',
    aimTitle: 'Point at a window or a frame',
    aimBody: 'Move the phone slowly. Tap where the window should go.',
    aimCenter: 'Place in the middle',
    fitTitle: 'Match the four corners',
    fitBody: 'Drag each corner onto the frame. Drag inside to move the picture.',
    fit: 'Fit', fill: 'Fill', zoom: 'Zoom', undo: 'Undo', next: 'Next',
    checkTitle: 'Check the shot',
    checkBody: 'Step left and right. If the window stays on the frame, lock it.',
    adjust: 'Adjust', lock: 'Lock',
    recReady: 'Locked. Touches will not move the window.',
    sound: 'Clip sound', room: 'Room mic', blend: 'Blend', swap: 'Swap clip', unlock: 'Unlock',
    ready: 'Holding steady', slow: 'Move slowly', lost: 'Lost. Tap to rescan', idle: 'Tap to place',
    weak: 'Show more of the frame edges so AURA can hold on.',
    recording: 'Recording',
    lostWarn: 'Tracking is weak. Hold on the frame before you record.',
    previewTitle: 'Your take',
    save: 'Save video', download: 'Download', retake: 'Retake', newClip: 'Swap clip',
    savedHint: 'Retake keeps the same window placement.',
    bright: 'Brightness', warm: 'Warmth', soft: 'Edge softness', shade: 'Frame shadow', depth: 'Depth effect',
    blendTitle: 'Natural blend', clipsTitle: 'Change the view', clipsBody: 'Same window, same size. Only the view changes.',
    done: 'Done',
    noCam: 'Camera is not available here',
    noCamBody: 'Open this page on your phone, or allow camera access. You can still try AURA in a sample room.',
    demo: 'Try the sample room', back: 'Back',
    noRec: 'This browser cannot record video. Try Safari on iPhone or Chrome on Android.',
    secs: 's',
  },
  ur: {
    tagline: 'Apni deewar par khirki kholo.',
    sub: 'Koi bhi clip apne kamre ki asli khirki ya frame mein lagao, aur wahin apni agli reel shoot karo.',
    pick: 'Shuru karne ke liye clip chuno',
    gallery: 'Gallery se',
    galleryHint: 'Apni video',
    privacy: 'Account ki zaroorat nahi. Aap ki clips isi phone par rehti hain.',
    stepAim: 'Aim', stepFit: 'Fit', stepCheck: 'Lock', stepRec: 'Record',
    aimTitle: 'Khirki ya frame par camera karo',
    aimBody: 'Phone ahista hilao. Jahan khirki lagani hai wahan tap karo.',
    aimCenter: 'Beech mein lagao',
    fitTitle: 'Chaar corners milao',
    fitBody: 'Har corner ko frame ke kone tak drag karo. Andar drag karke manzar sarkao.',
    fit: 'Fit', fill: 'Fill', zoom: 'Zoom', undo: 'Undo', next: 'Aage',
    checkTitle: 'Shot check karo',
    checkBody: 'Left aur right qadam lo. Khirki frame par tiki rahe to lock karo.',
    adjust: 'Theek karo', lock: 'Lock',
    recReady: 'Lock ho gaya. Ab touch se khirki nahi hilegi.',
    sound: 'Clip ki awaaz', room: 'Kamre ka mic', blend: 'Blend', swap: 'Clip badlo', unlock: 'Unlock',
    ready: 'Khirki tiki hai', slow: 'Ahista chalao', lost: 'Kho gaya. Tap karo', idle: 'Tap karke lagao',
    weak: 'Frame ke kinare zyada dikhao taake AURA pakar sake.',
    recording: 'Recording',
    lostWarn: 'Tracking kamzor hai. Record se pehle frame par ruko.',
    previewTitle: 'Aap ka take',
    save: 'Video save karo', download: 'Download', retake: 'Retake', newClip: 'Clip badlo',
    savedHint: 'Retake mein khirki wahin rahegi.',
    bright: 'Roshni', warm: 'Garmi', soft: 'Kinare ki narmi', shade: 'Frame ka saya', depth: 'Depth effect',
    blendTitle: 'Natural blend', clipsTitle: 'Manzar badlo', clipsBody: 'Wahi khirki, wahi size. Sirf manzar badlega.',
    done: 'Ho gaya',
    noCam: 'Yahan camera nahi mila',
    noCamBody: 'Yeh page phone par kholo ya camera ki ijazat do. Tab tak sample kamre mein AURA try kar sakte ho.',
    demo: 'Sample kamra try karo', back: 'Wapas',
    noRec: 'Yeh browser video record nahi kar sakta. iPhone par Safari ya Android par Chrome try karo.',
    secs: 's',
  },
};

let lang = (navigator.language || '').startsWith('ur') ? 'ur' : 'en';
try { lang = localStorage.getItem('aura.lang') || lang; } catch {}

export const getLang = () => lang;
export const t = k => S[lang][k] ?? S.en[k] ?? k;

export function setLang(l) {
  lang = l;
  try { localStorage.setItem('aura.lang', l); } catch {}
  applyLang();
}

export function applyLang() {
  document.documentElement.lang = lang === 'ur' ? 'ur-Latn' : 'en';
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll('[data-t-label]')) el.setAttribute('aria-label', t(el.dataset.tLabel));
}
