import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { PersonaType, WorkspaceDTO } from '@spendlog/contracts';
import { apiRequest } from '../lib/apiClient';
import { useAuth } from './AuthContext';

interface WorkspaceContextValue {
  workspaces: WorkspaceDTO[];
  activeWorkspace: WorkspaceDTO | null;
  loading: boolean;
  masked: boolean;
  toggleMasked: () => void;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  selectWorkspace: (id: string) => void;
  reloadWorkspaces: () => Promise<void>;
  enterDemo: (persona: PersonaType) => Promise<void>;
  exitDemo: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceDTO[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [masked, setMasked] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => {
    return typeof window !== 'undefined' && localStorage.getItem('sl_reduced_motion') === 'true';
  });

  useEffect(() => {
    if (reducedMotion) {
      document.documentElement.classList.add('reduced-motion');
    } else {
      document.documentElement.classList.remove('reduced-motion');
    }
    localStorage.setItem('sl_reduced_motion', String(reducedMotion));
  }, [reducedMotion]);

  const reloadWorkspaces = useCallback(async () => {
    if (!user) {
      setWorkspaces([]);
      setActiveId(null);
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest<{ workspaces: WorkspaceDTO[] }>('/api/v1/workspaces');
      setWorkspaces(data.workspaces);
      setActiveId((prev) => {
        if (prev && data.workspaces.some((w) => w.id === prev)) return prev;
        const personal = data.workspaces.find((w) => !w.isDemo);
        return personal?.id ?? data.workspaces[0]?.id ?? null;
      });
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    reloadWorkspaces();
  }, [reloadWorkspaces]);

  const selectWorkspace = (id: string) => {
    setActiveId(id);
  };

  const enterDemo = async (persona: PersonaType) => {
    const data = await apiRequest<{ workspace: WorkspaceDTO }>('/api/v1/demo/seed-or-reset', {
      method: 'POST',
      body: JSON.stringify({ persona }),
    });
    await reloadWorkspaces();
    setActiveId(data.workspace.id);
  };

  const exitDemo = async () => {
    await apiRequest('/api/v1/demo', { method: 'DELETE' });
    await reloadWorkspaces();
    const personal = workspaces.find((w) => !w.isDemo);
    if (personal) setActiveId(personal.id);
  };

  const toggleMasked = () => setMasked((m) => !m);

  const activeWorkspace = workspaces.find((w) => w.id === activeId) ?? workspaces[0] ?? null;

  return (
    <WorkspaceContext.Provider
      value={{
        workspaces,
        activeWorkspace,
        loading,
        masked,
        toggleMasked,
        reducedMotion,
        setReducedMotion,
        selectWorkspace,
        reloadWorkspaces,
        enterDemo,
        exitDemo,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
