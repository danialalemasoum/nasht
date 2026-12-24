// Every word on the site, in both languages.
const TEXT = {
fa: {
  name:'روی هم', other:'English',
  lead:'اینجا فقط یک عکس هست. هر کس عکسش را بگذارد، می‌رود توی همین یکی و دو تا عکس همدیگر را می‌خورند.',
  count:n=>n?`تا حالا ${n.toLocaleString('fa')} عکس توی این عکس رفته.`:'هنوز کسی عکسی نگذاشته. تو اولی باش.',
  alt:n=>`عکسی که از ${(n+1).toLocaleString('fa')} عکس قاطی شده ساخته شده است`,
  add:'عکست را بگذار', rules:'قوانین', del:'حذف با کد', close:'بستن', cancel:'انصراف',
  local:'نسخه‌ی آزمایشی: عکسی که می‌گذاری فقط در همین مرورگر می‌ماند و بقیه آن را نمی‌بینند. عکس شروع، نمونه است و با کامپیوتر ساخته شده.',
  play:'صداها را بشنو', stop:'بس است',
  testNote:'برای آزمایش:', undo:'آخری را بردار', fresh:'از نو شروع کن', freshAsk:'مطمئنی؟ همه پاک می‌شود',
  pick:'یک عکس انتخاب کن یا بکش اینجا', sound:'اگر خواستی، یک صدا هم بگذار (حداکثر ۵۰ ثانیه)', rec:'ضبط کن', recStop:s=>`پایان ضبط (${s.toLocaleString('fa')})`, file:'فایل صوتی',
  from:'صدا از کجا شروع شود؟', long:'این صدا بلندتر از ۵۰ ثانیه است. فقط ۵۰ ثانیه‌اش می‌ماند.', hear:'پیش‌شنیدن', secs:n=>`${n.toLocaleString('fa')} ثانیه`,
  agree:'این قوانین را قبول دارم', send:'قاطی‌اش کن', working:'در حال آماده شدن…', eating:'دارند همدیگر را می‌خورند…', done:'عکست رفت توی عکس.',
  ePhoto:'اول یک عکس انتخاب کن.', eAgree:'برای گذاشتن عکس باید قوانین را قبول کنی.',
  eBadPhoto:'این عکس باز نشد. یک فایل JPG یا PNG امتحان کن.', eBadAudio:'این صدا باز نشد. یک فایل MP3، WAV یا M4A امتحان کن.', eMic:'میکروفون باز نشد. اجازه‌ی مرورگر را ببین یا فایل صوتی بگذار.',
  codeNote:'اگر خواستی پسش بگیری، این کد را نگه دار:', delAsk:'کد شش‌حرفی‌ات را بنویس', remove:'حذف کن', delOk:'حذف شد و عکس بدون آن دوباره ساخته شد.', delNo:'چنین کدی پیدا نشد.',
  noSave:'مرورگر اجازه‌ی ذخیره نداد. تا وقتی صفحه باز است می‌ماند.',
  ruleList:['مسئولیت عکس و صدا با خودم است. مال خودم است یا اجازه‌اش را دارم.','آدم‌هایی که در آن دیده یا شنیده می‌شوند راضی‌اند.','محتوای نفرت‌آمیز، جنسی یا خشن نیست و کودک قابل شناسایی در آن نیست.','می‌دانم با عکس بقیه قاطی می‌شود و عکس‌های بعدی هم آن را می‌خورند.']
},
en: {
  name:'Rooye Ham', other:'فارسی',
  lead:'There is only one photo here. Add yours and it goes into this one, and the two eat into each other.',
  count:n=>n?`${n} ${n===1?'photo has':'photos have'} gone into this photo so far.`:'Nobody has added a photo yet. Be the first.',
  alt:n=>`One picture made of ${n+1} photos glitched together`,
  add:'Add your photo', rules:'Rules', del:'Remove with a code', close:'Close', cancel:'Cancel',
  local:'Test version: the photo you add stays in this browser and nobody else sees it. The starting photo is a computer-made sample.',
  play:'Hear the sounds', stop:'Stop',
  testNote:'For testing:', undo:'Take out the last one', fresh:'Start over', freshAsk:'Sure? This clears everything',
  pick:'Choose a photo or drop it here', sound:'Add a sound too, if you like (up to 50 seconds)', rec:'Record', recStop:s=>`Stop recording (${s})`, file:'Audio file',
  from:'Where should the sound start?', long:'This sound is longer than 50 seconds. Only 50 seconds are kept.', hear:'Preview', secs:n=>`${n} seconds`,
  agree:'I accept these rules', send:'Mix it in', working:'Getting ready…', eating:'They are eating into each other…', done:'Your photo is in.',
  ePhoto:'Choose a photo first.', eAgree:'Accept the rules to add your photo.',
  eBadPhoto:'That photo would not open. Try a JPG or PNG.', eBadAudio:'That sound would not open. Try an MP3, WAV or M4A.', eMic:'The microphone did not open. Check the browser permission or add an audio file.',
  codeNote:'Keep this code in case you want it back:', delAsk:'Enter your six-character code', remove:'Remove', delOk:'Removed. The picture was rebuilt without it.', delNo:'No upload has that code.',
  noSave:'The browser refused to save. It stays while this page is open.',
  ruleList:['I am responsible for the photo and sound. They are mine or I have permission.','The people seen or heard in them agree.','Nothing hateful, sexual or violent, and no identifiable child.','I know it mixes with other people’s photos and later photos will eat into it.']
}};
