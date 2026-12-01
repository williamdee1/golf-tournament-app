// The app's own navigator (see App.tsx). Screens get it as `navigation`, and their params as `route.params`.
export type AppNavigation = {
  navigate: (screen: string, params?: any) => void;
  // Shows a screen without adding a Back step
  replace: (screen: string, params?: any) => void;
  goBack: () => void;
};

export type AppRoute = { params: any };
