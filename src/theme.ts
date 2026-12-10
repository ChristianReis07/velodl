import { createTheme, type MantineColorsTuple } from "@mantine/core";

const cobalt: MantineColorsTuple = [
  "#EFF6FF",
  "#DBEAFE",
  "#BFDBFE",
  "#93C5FD",
  "#60A5FA",
  "#3B82F6",
  "#2563EB",
  "#1D4ED8",
  "#1E40AF",
  "#1E3A8A",
];

export const velodlTheme = createTheme({
  primaryColor: "cobalt",
  primaryShade: { light: 7, dark: 5 },
  defaultRadius: "sm",
  radius: {
    xs: "5px",
    sm: "8px",
    md: "10px",
    lg: "14px",
    xl: "18px",
  },
  fontFamily:
    "'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif",
  fontFamilyMonospace:
    "'IBM Plex Mono', 'Cascadia Code', Consolas, monospace",
  colors: {
    cobalt,
    dark: [
      "#EEF2F6",
      "#C5CEDB",
      "#8B95A3",
      "#646E7D",
      "#2B313B",
      "#262C36",
      "#1E2329",
      "#16191D",
      "#111418",
      "#0C0E11",
    ],
  },
  components: {
    Button: {
      defaultProps: {
        radius: "sm",
      },
    },
    TextInput: {
      defaultProps: {
        radius: "sm",
      },
    },
    Select: {
      defaultProps: {
        radius: "sm",
      },
    },
    SegmentedControl: {
      defaultProps: {
        radius: "sm",
      },
    },
    Modal: {
      defaultProps: {
        radius: "lg",
      },
    },
  },
});
