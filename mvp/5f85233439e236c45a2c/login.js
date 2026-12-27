import { $, destination, showMessage, url, view } from './shell.js';
import { signInStudent } from './roster.js';
import { cloudEnabled, cloudLogin } from './sync.js';

const role = view === 'teacher-login' ? 'teacher' : 'student';
const form = $(`#${role}-account-form`);
const feedback = $('#login-feedback');

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter || form.querySelector('button');
  const { account, password } = form.elements;
  const entered = password.value;
  password.value = '';
  button.disabled = true;
  try {
    if (cloudEnabled) {
      const register = button.name === 'register';
      await cloudLogin(role, account.value, entered, register ? url('teacher/login/') : '');
      if (register) {
        showMessage('请查收邮箱验证邮件，验证后返回这里登录。', false, feedback);
        return;
      }
    } else await signInStudent(account.value, entered);
    location.assign(url(destination(role)));
  } catch (error) {
    showMessage(error.message, true, feedback);
    password.focus();
  } finally {
    button.disabled = false;
  }
});
form.hidden = false;
