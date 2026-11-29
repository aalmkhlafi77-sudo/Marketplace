import { createContext, useContext } from 'react';

export const DEFAULT_WHATSAPP_TEMPLATE = 'مرحباً، أستفسر عن {{productTitle}} في متجر {{storeName}}. {{variant}} {{note}} {{productUrl}}';
const CustomizationContext = createContext(DEFAULT_WHATSAPP_TEMPLATE);
export const CustomizationProvider = CustomizationContext.Provider;
export function useWhatsAppTemplate(): string {
  return useContext(CustomizationContext);
}
