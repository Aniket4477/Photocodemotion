export const APP_NAME = 'Living ASCII Portrait';

const app = document.querySelector<HTMLDivElement>('#app');
if (app) {
  app.textContent = APP_NAME;
}
