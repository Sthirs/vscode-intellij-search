import { render } from 'preact';
import type { SeToHost } from '../../src/shared/protocol';
import { getVsCodeApi } from '../shared/vscode';
import { SearchEverywhereApp } from './App';
import './styles.css';

render(<SearchEverywhereApp api={getVsCodeApi<SeToHost>()} />, document.getElementById('root')!);
