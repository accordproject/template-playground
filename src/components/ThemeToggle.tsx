import { Switch, Tooltip } from "antd";
import { BulbOutlined, MoonOutlined } from "@ant-design/icons";
import useAppStore from "../store/store";

/**
 * Global dark/light mode toggle switch connected to the app store.
 */
const ThemeToggle = () => {
  const backgroundColor = useAppStore((state) => state.backgroundColor);
  const toggleDarkMode = useAppStore((state) => state.toggleDarkMode);
  const isDarkMode = backgroundColor === "#121212";

  return (
    <Tooltip title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}>
      <Switch
        size="small"
        checked={isDarkMode}
        onChange={toggleDarkMode}
        checkedChildren={<MoonOutlined />}
        unCheckedChildren={<BulbOutlined />}
        aria-label="Toggle theme"
      />
    </Tooltip>
  );
};

export default ThemeToggle;
