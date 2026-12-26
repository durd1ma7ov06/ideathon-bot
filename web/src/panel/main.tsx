import { createRoot } from 'react-dom/client';
import '../base.css';
import '../scene.css';
import './panel.css';
import { Panel } from './Panel.tsx';
import { paint } from './theme.ts';

paint();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
createRoot(document.getElementById('root')!).render(<Panel />);
