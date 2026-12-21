import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
class ErrorBoundary extends React.Component<React.PropsWithChildren, {failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed ? <main className="fatal"><h1>Let’s reopen your communication space</h1><p>Your saved vocabulary is still on this device.</p><button onClick={()=>location.reload()}>Reload</button></main> : this.props.children;}
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><App/></ErrorBoundary></React.StrictMode>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(error => { console.warn('Service worker registration skipped or blocked (offline cache requires a trusted HTTPS origin):', error); });
