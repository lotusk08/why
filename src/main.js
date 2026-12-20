import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { initTheme } from './lib/theme.svelte.js';
import { installHub } from './lib/hub-apps.js';

initTheme();
installHub('why');

export default mount(App, { target: document.getElementById('app') });
