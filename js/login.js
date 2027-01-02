// 进入网页前的登录：一组共用的用户名和密码。
// 这里只存校验值，看不出密码原文。但网页和代码都是公开的，懂技术的人可以绕过这一步，
// 所以只能用来给人看演示，不能靠它保护真实账目。真正的权限要等数据放到云端再做。
const Gate = {
  salt: '0b0e6fff378322216f244d6ec0f3a451',
  rounds: 310000,
  hash: '9d09138d46ca956a7a59dea79cc1a30f636c484d25826fd0b0b7e7dbe2cffa54',
  key: 'club-ledger-login',

  passed() { return localStorage.getItem(this.key) === this.hash; },
  async check(name, password) {
    const bytes = new TextEncoder().encode(`${name.trim().toLowerCase()}\n${password.trim()}`);
    const salt = Uint8Array.from(this.salt.match(/../g), (x) => parseInt(x, 16));
    const key = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: this.rounds }, key, 256);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('') === this.hash;
  },
  enter() { localStorage.setItem(this.key, this.hash); },
  leave() { localStorage.removeItem(this.key); },
};
