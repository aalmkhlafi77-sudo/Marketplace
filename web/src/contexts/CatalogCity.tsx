import { createContext, useContext, useState, type ReactNode } from 'react';

const CatalogCityContext = createContext({ city: '', setCity: (_city: string) => {} });

export function CatalogCityProvider({ children }: { children: ReactNode }) {
  const [city, setCity] = useState('');
  return <CatalogCityContext.Provider value={{ city, setCity }}>{children}</CatalogCityContext.Provider>;
}

export function useCatalogCity() {
  return useContext(CatalogCityContext);
}
