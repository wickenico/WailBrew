import { System } from "@wailsio/runtime";
import { useEffect, useRef, useState } from "react";

const MIN_WIDTH = 180;
const MAX_WIDTH = 400;

/** Sidebar width (drag to resize, persisted), collapsed state and the macOS inset title bar flag. */
export function useSidebar() {
    const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
        const saved = localStorage.getItem("sidebarWidth");
        return saved ? parseInt(saved, 10) : 220;
    });
    const [isResizing, setIsResizing] = useState(false);
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(
        () => localStorage.getItem("sidebarCollapsed") === "true",
    );
    // macOS uses an inset, transparent title bar so the sidebar's collapse
    // toggle can sit next to the traffic lights; other platforms keep their
    // normal title bar and don't need the extra top clearance.
    const [isMacInsetTitleBar, setIsMacInsetTitleBar] = useState(false);
    const sidebarRef = useRef<HTMLElement>(null);

    useEffect(() => {
        System.Environment()
            .then((env) => {
                if (env.OS === "darwin") setIsMacInsetTitleBar(true);
            })
            .catch(() => {});
    }, []);

    const toggleSidebarCollapsed = () => {
        setIsSidebarCollapsed((prev) => {
            const next = !prev;
            localStorage.setItem("sidebarCollapsed", next.toString());
            return next;
        });
    };

    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!isResizing) return;
            const newWidth = e.clientX;
            if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) {
                setSidebarWidth(newWidth);
            }
        };

        const handleMouseUp = () => {
            if (isResizing) {
                setIsResizing(false);
                localStorage.setItem("sidebarWidth", sidebarWidth.toString());
            }
        };

        if (isResizing) {
            document.addEventListener("mousemove", handleMouseMove);
            document.addEventListener("mouseup", handleMouseUp);
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
        }

        return () => {
            document.removeEventListener("mousemove", handleMouseMove);
            document.removeEventListener("mouseup", handleMouseUp);
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
        };
    }, [isResizing, sidebarWidth]);

    return {
        sidebarWidth,
        sidebarRef,
        isSidebarCollapsed,
        toggleSidebarCollapsed,
        isMacInsetTitleBar,
        handleResizeStart: () => setIsResizing(true),
    };
}
