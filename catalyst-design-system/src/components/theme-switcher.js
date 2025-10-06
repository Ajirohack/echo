"use strict";
"use client";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ThemeSwitcher = ThemeSwitcher;
const jsx_runtime_1 = require("react/jsx-runtime");
const next_themes_1 = require("next-themes");
const button_1 = require("./button");
const dropdown_menu_1 = require("./dropdown-menu");
const lucide_react_1 = require("lucide-react");
const utils_1 = require("../lib/utils");
function ThemeSwitcher() {
    const { theme, setTheme } = (0, next_themes_1.useTheme)();
    const themes = [
        { value: "light", label: "LIGHT", icon: lucide_react_1.Sun },
        { value: "dark", label: "DARK", icon: lucide_react_1.Moon },
        { value: "theme-blue", label: "BLUE", icon: lucide_react_1.Palette },
        { value: "theme-green", label: "GREEN", icon: lucide_react_1.Palette },
        { value: "theme-purple", label: "PURPLE", icon: lucide_react_1.Palette },
    ];
    return ((0, jsx_runtime_1.jsxs)(dropdown_menu_1.DropdownMenu, { children: [(0, jsx_runtime_1.jsx)(dropdown_menu_1.DropdownMenuTrigger, { asChild: true, children: (0, jsx_runtime_1.jsxs)(button_1.Button, { variant: "ghost", size: "icon", className: "h-9 w-9 rounded-full", children: [(0, jsx_runtime_1.jsx)(lucide_react_1.Sun, { className: "h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" }), (0, jsx_runtime_1.jsx)(lucide_react_1.Moon, { className: "absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" }), (0, jsx_runtime_1.jsx)("span", { className: "sr-only", children: "Toggle theme" })] }) }), (0, jsx_runtime_1.jsxs)(dropdown_menu_1.DropdownMenuContent, { align: "end", className: "font-mono", children: [themes.slice(0, 2).map((themeOption) => {
                        const Icon = themeOption.icon;
                        return ((0, jsx_runtime_1.jsxs)(dropdown_menu_1.DropdownMenuItem, { onClick: () => setTheme(themeOption.value), className: (0, utils_1.cn)("font-mono", theme === themeOption.value && "bg-accent"), children: [(0, jsx_runtime_1.jsx)(Icon, { className: "mr-2 h-4 w-4" }), (0, jsx_runtime_1.jsx)("span", { children: themeOption.label }), theme === themeOption.value && (0, jsx_runtime_1.jsx)(lucide_react_1.Check, { className: "ml-auto h-4 w-4" })] }, themeOption.value));
                    }), (0, jsx_runtime_1.jsx)(dropdown_menu_1.DropdownMenuSeparator, {}), themes.slice(2).map((themeOption) => {
                        const Icon = themeOption.icon;
                        return ((0, jsx_runtime_1.jsxs)(dropdown_menu_1.DropdownMenuItem, { onClick: () => setTheme(themeOption.value), className: (0, utils_1.cn)("font-mono", theme === themeOption.value && "bg-accent"), children: [(0, jsx_runtime_1.jsx)(Icon, { className: "mr-2 h-4 w-4" }), (0, jsx_runtime_1.jsx)("span", { children: themeOption.label }), theme === themeOption.value && (0, jsx_runtime_1.jsx)(lucide_react_1.Check, { className: "ml-auto h-4 w-4" })] }, themeOption.value));
                    })] })] }));
}
//# sourceMappingURL=theme-switcher.js.map