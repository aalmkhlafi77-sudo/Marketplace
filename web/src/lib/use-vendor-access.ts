import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { api } from '../api';
import type { User } from '../App';
import type { EditorOptions } from './vendor-product-model';

const pending = new Map<string, Promise<EditorOptions>>();
function accessFor(id: string) {
  let request = pending.get(id);
  if (!request) {
    request = api<EditorOptions>('GET', '/api/vendor/product-editor-options').finally(() => pending.delete(id));
    pending.set(id, request);
  }
  return request;
}

export function useVendorAccess(user: User | null) {
  const [options, setOptions] = useState<EditorOptions | null>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    let active = true;
    setOptions(null);
    if (user?.role === 'vendor') accessFor(user.id)
      .then(value => { if (active) setOptions(value); }).catch(() => {});
    return () => { active = false; };
  }, [user?.id, user?.role, pathname]);
  const approved = Boolean(options && ['approved', 'selling_enabled'].includes(options.storeStatus));
  return { options, approved, canCreate: approved && options?.subscription?.canCreateProducts === true };
}
