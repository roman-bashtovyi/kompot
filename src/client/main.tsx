import { render } from 'preact';
import { App } from './app';
import './styles.css';
import { initTelegram } from './tg';

initTelegram();
render(<App />, document.getElementById('app')!);
