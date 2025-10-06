"use strict";
"use client";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ThemeProvider = ThemeProvider;
const jsx_runtime_1 = require("react/jsx-runtime");
const next_themes_1 = require("next-themes");
function ThemeProvider({ children, ...props }) {
    return ((0, jsx_runtime_1.jsx)(next_themes_1.ThemeProvider, { attribute: "class", defaultTheme: "light", enableSystem: false, themes: ["light", "dark", "theme-blue", "theme-green", "theme-purple"], ...props, children: children }));
}
//# sourceMappingURL=theme-provider.js.map