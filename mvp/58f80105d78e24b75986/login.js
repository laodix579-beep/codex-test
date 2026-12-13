import { $, destination, showMessage, url } from './shell.js';
import { signInStudent } from './roster.js';

const form = $('#student-account-form');
const feedback = $('#login-feedback');

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter || form.querySelector('button');
  const { account, password } = form.elements;
  const entered = password.value;
  password.value = '';
  button.disabled = true;
  try {
    await signInStudent(account.value, entered);
    location.assign(url(destination('student')));
  } catch (error) {
    showMessage(error.message, true, feedback);
    password.focus();
  } finally {
    button.disabled = false;
  }
});
form.hidden = false;
