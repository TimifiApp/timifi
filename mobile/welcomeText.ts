export const cleanName = (s: string) => s.normalize('NFC').trim().replace(/ +/g, ' ')
export function splitName(s: string) {
  const [given, ...rest] = cleanName(s).split(' ')
  return { given, family: rest.join(' ') }
}
export const validName = (s: string) =>
  s.length <= 48 && /\p{L}/u.test(s) && /^[\p{L}\p{M} .’'\-\u200C]+$/u.test(s)
export function greeting(i: number, fa: boolean, given?: string) {
  const n = given?.trim()
  const lines = fa
    ? [
        n ? `سلام ${n}، از کجا شروع کنیم؟` : 'از کجا شروع کنیم؟',
        'چی توی ذهنته؟',
        n ? `${n}، امروز چی بسازیم؟` : 'امروز چی بسازیم؟',
        'کدوم کار رو از لیست خط بزنیم؟',
        n ? `${n}، بریم سراغ چی؟` : 'بریم سراغ چی؟',
        'یه ایده داری یا یه سؤال؟',
        n ? `خوش اومدی ${n}!` : 'خوش اومدی!',
        'امروز چی رو با هم حل کنیم؟',
      ]
    : [
        n ? `Hi ${n}, where shall we start?` : 'Where shall we start?',
        'What’s on your mind?',
        n ? `${n}, what shall we make today?` : 'What shall we make today?',
        'What can we tick off your list?',
        n ? `What’s next, ${n}?` : 'What’s next?',
        'An idea or a question?',
        n ? `Good to see you, ${n}!` : 'Good to see you!',
        'What shall we figure out today?',
      ]
  return lines[i % lines.length]
}
