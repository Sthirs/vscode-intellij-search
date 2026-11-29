import { render } from 'preact';
import type { FindToHost } from '../../src/shared/protocol';
import { getVsCodeApi } from '../shared/vscode';
import { FindInFilesApp } from './App';
import './styles.css';

const api = getVsCodeApi<FindToHost>();
render(<FindInFilesApp api={api} />, document.getElementById('root')!);
