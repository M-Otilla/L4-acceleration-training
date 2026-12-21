import { createApp, h } from 'vue';
import { RouterView } from 'vue-router';
import { createAppRouter } from './router.js';

const app = createApp({ render: () => h(RouterView) });
app.use(createAppRouter());
app.mount('#app');
