<template>
  <main class="login-page">
    <div class="login-layout">
      <WeatherFilm />
      <section class="login-card" :class="{ registering: tab === 'register' }" aria-labelledby="access-title">
        <header class="login-header">
          <div>
            <h2 id="access-title">{{ tab === 'login' ? '欢迎回来' : '创建账号' }}</h2>
            <p>{{ tab === 'login' ? '登录智慧气象智能体平台' : '注册后可浏览数据并上传气象文件' }}</p>
          </div>
          <svg class="assistant" viewBox="0 0 108 92" fill="none" aria-hidden="true">
            <defs>
              <radialGradient id="shell" cx=".38" cy=".22" r=".8">
                <stop stop-color="white"/>
                <stop offset=".58" stop-color="#ebf6ff"/>
                <stop offset=".92" stop-color="#a9ceff"/>
                <stop offset="1" stop-color="#81b3ff"/>
              </radialGradient>
              <linearGradient id="visor" x2="0" y2="1">
                <stop stop-color="#224479"/>
                <stop offset="1" stop-color="#061939"/>
              </linearGradient>
              <linearGradient id="ear" x1="0" y1="0" x2=".8" y2="1">
                <stop stop-color="#68d6ff"/>
                <stop offset="1" stop-color="#1261f4"/>
              </linearGradient>
            </defs>
            <ellipse cx="52" cy="85" rx="23" ry="3" fill="#daeaff"/>
            <g transform="rotate(-8 52 45)">
              <path d="M52 24V10" stroke="#498df8" stroke-width="3"/>
              <circle cx="52" cy="9" r="5.5" fill="url(#ear)"/>
              <circle cx="51" cy="7" r="1.5" fill="#c8fbff"/>
              <rect x="9" y="39" width="86" height="24" rx="11" fill="url(#ear)"/>
              <rect x="16" y="19" width="72" height="58" rx="26" fill="url(#shell)" stroke="#c0dcff"/>
              <rect x="24" y="31" width="54" height="36" rx="17" fill="url(#visor)" stroke="#fff" stroke-width="2"/>
              <path d="M41 45v7m20-7v7" stroke="#69efff" stroke-width="5.5" stroke-linecap="round"/>
              <path d="M47 55q4 4 8 0" stroke="#69efff" stroke-width="2.2" stroke-linecap="round"/>
            </g>
            <path d="M91 7q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z" fill="#227bff"/>
            <path d="M12 22q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7Z" fill="#63b9ff"/>
          </svg>
        </header>
        <el-form :key="tab" label-position="top" @submit.prevent="submit">
          <el-form-item label="用户名">
            <el-input
              v-model="activeForm.username"
              :name="tab === 'login' ? 'login_username' : 'register_username'"
              :autocomplete="tab === 'login' ? 'username' : 'off'"
              :prefix-icon="User"
              :placeholder="tab === 'login' ? '请输入用户名' : '3-32 个字符'"
            />
          </el-form-item>
          <el-form-item label="密码">
            <el-input
              v-model="activeForm.password"
              :name="tab === 'login' ? 'login_password' : 'register_password'"
              type="password"
              show-password
              :autocomplete="tab === 'login' ? 'current-password' : 'new-password'"
              :prefix-icon="Lock"
              :placeholder="tab === 'login' ? '请输入密码' : '至少 8 位'"
            />
          </el-form-item>
          <template v-if="tab === 'register'">
            <el-form-item label="确认密码">
              <el-input
                v-model="activeForm.confirm"
                name="register_password_confirm"
                :prefix-icon="Lock"
                placeholder="请再次输入密码"
                type="password"
                show-password
                autocomplete="new-password"
              />
            </el-form-item>
            <div class="login-grid">
              <el-form-item label="姓名（选填）">
                <el-input v-model="activeForm.real_name" maxlength="64" />
              </el-form-item>
              <el-form-item label="单位/部门（选填）">
                <el-input v-model="activeForm.organization" maxlength="128" />
              </el-form-item>
              <el-form-item label="邮箱（选填）">
                <el-input v-model="activeForm.email" maxlength="128" />
              </el-form-item>
              <el-form-item label="手机号（选填）">
                <el-input v-model="activeForm.phone" maxlength="32" />
              </el-form-item>
            </div>
          </template>
          <p v-if="error" class="login-error" role="alert">{{ error }}</p>
          <el-button type="primary" class="login-btn" :loading="busy" native-type="submit">
            {{ tab === 'login' ? '登录' : '注册并登录' }}
            <el-icon v-if="!busy"><Right /></el-icon>
          </el-button>
        </el-form>
        <p class="login-switch">
          {{ tab === 'login' ? '还没有账号？' : '已有账号？' }}
          <button type="button" :disabled="busy" @click="selectTab(tab === 'login' ? 'register' : 'login')">
            {{ tab === 'login' ? '立即注册' : '返回登录' }}
          </button>
        </p>
      </section>
    </div>
  </main>
</template>

<script setup>
import { computed, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { Lock, Right, User } from "@element-plus/icons-vue";
import WeatherFilm from "../components/WeatherFilm.vue";
import { login, register } from "../api";

const router = useRouter();
const tab = ref("login");
const busy = ref(false);
const error = ref("");
const loginForm = reactive({ username: "", password: "" });
const registerForm = reactive({
  username: "", password: "", confirm: "",
  real_name: "", organization: "", email: "", phone: "",
});
const activeForm = computed(() => tab.value === "login" ? loginForm : registerForm);

function selectTab(nextTab) {
  tab.value = nextTab;
  error.value = "";
}

async function submit() {
  if (busy.value) return;
  const form = activeForm.value;
  error.value = "";
  if (form.username.length < 3) return (error.value = "用户名至少 3 个字符");
  if (form.password.length < 8) return (error.value = "密码至少 8 位");
  if (tab.value === "register" && form.password !== form.confirm) return (error.value = "两次密码不一致");
  if (tab.value === "register" && form.real_name.length > 64) return (error.value = "姓名不能超过 64 个字符");
  if (tab.value === "register" && form.organization.length > 128) return (error.value = "单位/部门不能超过 128 个字符");
  if (tab.value === "register" && form.email.length > 128) return (error.value = "邮箱不能超过 128 个字符");
  if (tab.value === "register" && form.phone.length > 32) return (error.value = "手机号不能超过 32 个字符");
  busy.value = true;
  try {
    if (tab.value === "login") {
      await login(form.username, form.password);
    } else {
      await register({
        username: form.username, password: form.password,
        real_name: form.real_name || null, organization: form.organization || null,
        email: form.email || null, phone: form.phone || null,
      });
    }
    router.push("/");
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
:global(.app:has(> .login-page)) {
  height: 100dvh;
  background: #03122b;
}
.login-page {
  position: relative;
  isolation: isolate;
}
.login-layout {
  height: 100%;
  display: flex;
  overflow: auto;
  gap: 24px;
  padding-inline: 6.8vw 8.5vw;
}
.login-card {
  color-scheme: light;
  --text: #102440;
  --muted: #728197;
  --border: #d5dfeb;
  --field: #f8fafd;
  --primary: #1369ed;
  --el-text-color-placeholder: #7689a3;
  --el-text-color-regular: #314963;
  flex: none;
  align-self: flex-start;
  margin-block: auto;
  width: clamp(380px, 31vw, 458px);
  padding: clamp(32px, 2.9vw, 46px);
  border-radius: 24px;
  background: #fbfdff;
  color: var(--text);
}
.login-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 30px;
}
.login-header h2 {
  margin: 0;
  font-size: clamp(28px, 2vw, 32px);
  line-height: 1.3;
}
.login-header p {
  margin: 9px 0 0;
  font-size: 15px;
  color: #53657e;
  line-height: 1.5;
}
.assistant { width: 28%; flex: none; }
.login-card :deep(.el-form-item) { margin-bottom: 21px; }
.login-card :deep(.el-form-item__label) {
  color: #253c59;
  font-weight: 500;
  margin-bottom: 8px;
}
.login-card :deep(.el-input__wrapper) {
  padding: 0 14px;
  min-height: 48px;
}
.login-card :deep(.el-input__wrapper.is-focus) {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}
.login-card :deep(.el-input__prefix),
.login-card :deep(.el-input__password) { font-size: 18px; }
.login-card :deep(.el-input__inner) { font-size: 15px; }
.login-btn {
  --el-button-bg-color: var(--primary);
  --el-button-hover-bg-color: #095bda;
  --el-button-active-bg-color: #0648af;
  width: 100%;
  height: 48px;
  border: 0;
  border-radius: 10px;
  margin-top: 9px;
  font-size: 16px;
  font-weight: 600;
  color: #fff;
}
.login-btn .el-icon { margin-left: 9px; font-size: 18px; }
.login-error { margin: 0 0 8px; font-size: 14px; color: #bd2a32; overflow-wrap: anywhere; }
.login-switch {
  margin: 24px 0 0;
  color: #53657e;
  font-size: 14px;
  text-align: center;
}
.login-switch button {
  font: inherit;
  font-weight: 600;
  border: 0;
  padding: 5px 2px;
  color: #095fd9;
  background: none;
  cursor: pointer;
}
.login-switch button:hover { text-decoration: underline; }
.login-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 14px; }
.registering { padding-block: 24px; }
.registering .login-header { margin-bottom: 18px; }
.registering .login-header p { font-size: 13px; }
.registering .assistant { width: 21%; }
.registering :deep(.el-form-item) { margin-bottom: 12px; }
.registering :deep(.el-form-item__label) { margin-bottom: 4px; font-size: 13px; }
.registering :deep(.el-input__wrapper) { min-height: 40px; }
.registering .login-switch { margin-top: 14px; }
@media (max-width: 1050px) {
  .login-layout { padding-inline: 5vw; }
  .login-card { width: 352px; padding-inline: 28px; }
}
@media (max-width: 860px) {
  .login-layout { padding-inline: 4vw; gap: 16px; }
  .login-card { width: 328px; padding-inline: 24px; }
}
@media (max-height: 680px) and (min-width: 721px) {
  .login-layout { padding-block: 12px; }
  .login-card { padding-block: 20px; }
  .login-header, .login-card :deep(.el-form-item) { margin-bottom: 14px; }
  .login-switch { margin-top: 14px; }
}
@media (max-width: 720px) {
  .login-layout {
    flex-direction: column;
    align-items: center;
    padding: 0 16px 24px;
    gap: 0;
  }
  .login-card {
    width: min(100%, 420px);
    align-self: center;
    margin-block: 0;
    padding: 24px clamp(18px, 6vw, 28px);
    border-radius: 20px;
  }
  .login-header { margin-bottom: 20px; }
  .login-header h2 { font-size: 25px; }
  .login-header p { font-size: 13px; margin-top: 5px; }
  .login-switch { margin-top: 14px; }
}
@media (max-width: 720px) and (max-height: 700px) {
  .login-card { padding-block: 16px; }
  .login-header, .login-card :deep(.el-form-item) { margin-bottom: 14px; }
  .login-switch { margin-top: 8px; }
}
</style>
