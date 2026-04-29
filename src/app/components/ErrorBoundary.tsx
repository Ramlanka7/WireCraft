import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Top-level error boundary.  Catches unhandled render errors so the
 * app never shows a completely blank white screen.  Provides a manual
 * reload path so the user is never stuck.
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[WireCraft] Unhandled render error:", error, info.componentStack);
  }

  private handleReload = () => {
    this.setState({ error: null });
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: "100vh",
            gap: "1rem",
            fontFamily: "system-ui, sans-serif",
            background: "#0f172a",
            color: "#f8fafc",
            padding: "2rem",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: "2rem" }}>⚠</div>
          <h1 style={{ margin: 0, fontSize: "1.25rem", color: "#f87171" }}>
            Something went wrong
          </h1>
          <p style={{ margin: 0, color: "#94a3b8", maxWidth: "480px", fontSize: "0.875rem" }}>
            {this.state.error.message}
          </p>
          <button
            onClick={this.handleReload}
            style={{
              marginTop: "0.5rem",
              padding: "0.5rem 1.25rem",
              background: "#3b82f6",
              border: "none",
              borderRadius: "6px",
              color: "#fff",
              cursor: "pointer",
              fontSize: "0.875rem",
            }}
          >
            Reload WireCraft
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
