// Local dev builds get their own app id and name, so they install next to
// the production app instead of replacing it (and its saved entries).
const IS_DEV = process.env.APP_VARIANT === 'development';

module.exports = ({ config }) => ({
  ...config,
  name: IS_DEV ? `${config.name} (Dev)` : config.name,
  // Dev builds get a blue "blueprint" icon with DEV caution tape, so the
  // two apps can't be mixed up on the home screen.
  icon: IS_DEV ? './assets/dev/icon.png' : config.icon,
  android: {
    ...config.android,
    package: IS_DEV ? `${config.android.package}.dev` : config.android.package,
    adaptiveIcon: IS_DEV
      ? {
          foregroundImage: './assets/dev/adaptive-foreground.png',
          backgroundImage: './assets/dev/adaptive-background.png',
          backgroundColor: '#1f4fa3',
          monochromeImage: './assets/dev/adaptive-monochrome.png',
        }
      : config.android.adaptiveIcon,
  },
  // Over-the-air updates are only for the production app; dev builds run
  // whatever Metro serves.
  updates: { ...config.updates, enabled: !IS_DEV },
  ios: {
    ...config.ios,
    bundleIdentifier: IS_DEV ? `${config.ios.bundleIdentifier}.dev` : config.ios.bundleIdentifier,
  },
});
