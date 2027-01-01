import { Toaster } from "react-hot-toast";

/** Where toasts appear, and their look in both themes. */
export default function AppToaster() {
    return (
        <Toaster
            position="bottom-center"
            reverseOrder={false}
            gutter={8}
            containerStyle={{
                bottom: 16,
                left: 16,
                right: 16,
            }}
            toastOptions={{
                duration: 4000,
                style: {
                    background: "var(--toast-bg)",
                    color: "var(--toast-text)",
                    border: "1px solid var(--glass-border-strong)",
                    borderRadius: "12px",
                    backdropFilter: "blur(12px)",
                    WebkitBackdropFilter: "blur(12px)",
                    boxShadow: "var(--glass-shadow-strong)",
                },
                success: {
                    iconTheme: {
                        primary: "var(--success)",
                        secondary: "var(--toast-bg)",
                    },
                },
                error: {
                    duration: 6000,
                    iconTheme: {
                        primary: "var(--error-color)",
                        secondary: "var(--toast-bg)",
                    },
                },
            }}
        />
    );
}
