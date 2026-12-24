import { Component, type ErrorInfo, type ReactNode } from "react";
import { t } from "../lib/i18n";
import { EmptyState } from "./States";
import { WindowControls } from "./WindowControls";

interface Props {
  children: ReactNode;
}

export class CrashScreen extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const text = t.common.crash;
    return (
      <main className="crash" data-tauri-drag-region>
        <WindowControls />
        <EmptyState
          title={text.title}
          action={<button type="button" className="btn-ghost is-primary" autoFocus onClick={() => location.reload()}>{text.reload}</button>}
        >
          {text.body}
        </EmptyState>
      </main>
    );
  }
}
