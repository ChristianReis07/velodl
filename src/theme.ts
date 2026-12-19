import { createTheme, type MantineColorsTuple } from "@mantine/core";

const signal: MantineColorsTuple = [
  "#FFF3ED",
  "#FFE2D4",
  "#FFC1A6",
  "#FF9A70",
  "#FF733B",
  "#FF5412",
  "#D93D00",
  "#B53200",
  "#8F2800",
  "#6B1E00",
];

export const velodlTheme = createTheme({
  primaryColor: "signal",
  primaryShade: { light: 6, dark: 5 },
  defaultRadius: "sm",
  radius: {
    xs: "0px",
    sm: "2px",
    md: "2px",
    lg: "2px",
    xl: "2px",
  },
  fontFamily:
    "'Space Grotesk', 'Segoe UI', system-ui, -apple-system, sans-serif",
  fontFamilyMonospace:
    "'IBM Plex Mono', 'Cascadia Code', Consolas, monospace",
  colors: {
    signal,
    dark: [
      "#ECEAE4",
      "#C9C6BD",
      "#A8A69E",
      "#8C8A82",
      "#3A3A35",
      "#22221F",
      "#181816",
      "#111110",
      "#0B0B0A",
      "#050504",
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
    NumberInput: {
      defaultProps: {
        radius: "sm",
      },
    },
    Select: {
      defaultProps: {
        radius: "sm",
      },
    },
    Modal: {
      defaultProps: {
        radius: "sm",
      },
    },
  },
});
