"use strict";
"use client";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Logo = Logo;
const jsx_runtime_1 = require("react/jsx-runtime");
const utils_1 = require("../lib/utils");
function Logo({ className, variant = "full", size = "md", ...props }) {
    const sizeClasses = {
        sm: "h-6 w-6 text-sm",
        md: "h-8 w-8 text-base",
        lg: "h-12 w-12 text-xl"
    };
    if (variant === "symbol") {
        return ((0, jsx_runtime_1.jsx)("div", { className: (0, utils_1.cn)("flex items-center justify-center rounded-md bg-primary text-primary-foreground font-mono font-bold", sizeClasses[size], className), ...props, children: "C" }));
    }
    if (variant === "text") {
        return ((0, jsx_runtime_1.jsx)("div", { className: (0, utils_1.cn)("font-mono font-bold text-primary", size === "sm" && "text-sm", size === "md" && "text-base", size === "lg" && "text-xl", className), ...props, children: "CATALYST" }));
    }
    return ((0, jsx_runtime_1.jsxs)("div", { className: (0, utils_1.cn)("flex items-center gap-2", className), ...props, children: [(0, jsx_runtime_1.jsx)("div", { className: (0, utils_1.cn)("flex items-center justify-center rounded-md bg-primary text-primary-foreground font-mono font-bold", sizeClasses[size]), children: "C" }), (0, jsx_runtime_1.jsx)("span", { className: (0, utils_1.cn)("font-mono font-bold text-primary", size === "sm" && "text-sm", size === "md" && "text-base", size === "lg" && "text-xl"), children: "CATALYST" })] }));
}
//# sourceMappingURL=logo.js.map