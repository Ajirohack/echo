"use client";
import { ThemeProvider as NextThemesProvider } from "next-themes";
export function ThemeProvider({ children, ...props }) {
    return (<NextThemesProvider attribute="class" defaultTheme="light" enableSystem={false} themes={["light", "dark", "theme-blue", "theme-green", "theme-purple"]} {...props}>
      {children}
    </NextThemesProvider>);
}
//# sourceMappingURL=theme-provider.jsx.map