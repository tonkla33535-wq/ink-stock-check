// นับของในภาพด้วย Claude API ใช้คีย์ของเจ้าของเครื่อง
const Anthropic = require('@anthropic-ai/sdk');
const { fail } = require('./store.js');
async function count(apiKey, prompt, images) {
  const client = new Anthropic({ apiKey, timeout: 180000, ...(process.env.STOCK_CLAUDE_API ? { baseURL: process.env.STOCK_CLAUDE_API } : {}) });
  let r; try {
    r = await client.beta.messages.create({ model: 'claude-opus-5-6', max_tokens: 16000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', messages: [{ role: 'user', content: [...images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: prompt }] }] });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw fail('ai', 'Claude API key ไม่ถูกต้อง ตรวจในหน้าตั้งค่า');
    if (e instanceof Anthropic.RateLimitError) throw fail('ai', 'ใช้ Claude ถี่เกินไป รอสักครู่แล้วลองใหม่');
    if (e instanceof Anthropic.BadRequestError) throw fail('ai', /credit/i.test(e.message) ? 'เครดิต Claude API หมด เติมเครดิตก่อน' : 'Claude ไม่รับภาพนี้ ลองถ่ายใหม่');
    if (e instanceof Anthropic.APIConnectionError) throw fail('ai', 'ต่อ Claude ไม่ได้ ตรวจอินเทอร์เน็ตของคอม');
    throw fail('ai', 'Claude นับไม่สำเร็จ ลองใหม่ภายหลัง');
  }
  if (r.stop_reason !== 'end_turn') throw fail('ai', 'Claude ตอบไม่ครบ ลองใหม่อีกครั้ง');
  const t = r.content.filter(b => b.type === 'text').map(b => b.text).join(''), a = t.indexOf('['), b = t.lastIndexOf(']');
  try { return JSON.parse(t.slice(a, b + 1)); } catch { throw fail('ai', 'Claude ตอบผิดรูปแบบ ลองใหม่อีกครั้ง'); }
}
module.exports = { count };
