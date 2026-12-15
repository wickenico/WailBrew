import { Moon, Sun } from "lucide-react";
import type React from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "../context/ThemeContext";

const ThemeToggle: React.FC = () => {
    const { theme, toggleTheme } = useTheme();
    const { t } = useTranslation();
    const label = theme === "dark" ? t("common.switchToLight") : t("common.switchToDark");

    return (
        <button type="button" onClick={toggleTheme} className="theme-toggle" aria-label={label} title={label}>
            {theme === "dark" ? <Sun size={16} strokeWidth={2} /> : <Moon size={16} strokeWidth={2} />}
        </button>
    );
};

export default ThemeToggle;
