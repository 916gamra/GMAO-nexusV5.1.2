import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InterventionReportModal, {
  buildInitialReportFields,
  getInterventionReportDraftKey,
} from '../../presentation/pages/corrective/components/InterventionReportModal';

describe('InterventionReportModal (RPT-MODAL-P0)', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
    document.body.classList.remove('gmao-printing-technical-report');
    vi.restoreAllMocks();
  });

  it('builds factual auto-fill without fabricating executive summary, RCA, or recommendations', () => {
    const fields = buildInitialReportFields(
      {
        id: 'bt-42',
        num_bt: 'BT-2026-042',
        date_fin: '2026-11-10',
        code_machine: 'EXT-04',
        type_panne: 'Mécanique',
        anomalie: 'Échauffement palier réducteur',
        temps_intervention_calc: '01:45',
        intervenant: 'Karim Benali',
      },
      {
        id_machine_registered: 'EXT-04',
        designation: 'Extrudeuse Bivis 75mm',
      },
      'Karim Benali'
    );

    expect(fields.date).toBe('10/11/2026');
    expect(fields.code_machine).toBe('EXT-04');
    expect(fields.equipment_type).toBe('Extrudeuse Bivis 75mm');
    expect(fields.ref_bt).toBe('BT-2026-042');
    expect(fields.maintenance_type).toBe('Corrective');
    expect(fields.downtime).toBe('01:45');
    expect(fields.defect_nature).toBe('Type Mécanique — Échauffement palier réducteur');
    expect(fields.tech_name).toBe('Karim Benali');
    expect(fields.doc_ref).toBe('RT-BT-2026-042');

    // Manual fields remain strictly empty (zero fabrication)
    expect(fields.executive_summary).toBe('');
    expect(fields.rca_1_component).toBe('');
    expect(fields.root_cause_detail).toBe('');
    expect(fields.action_repair_1).toBe('');
    expect(fields.reco_1).toBe('');
  });

  it('renders formatted A4 document when opened without context (manual empty mode)', async () => {
    await act(async () => {
      root = createRoot(container);
      root.render(<InterventionReportModal isOpen={true} onClose={() => {}} />);
    });

    const portal = document.body.querySelector('#gmao-report-print-portal');
    expect(portal).not.toBeNull();
    expect(portal?.textContent).toContain('Rapport Technique d’Intervention et de Maintenance');
    expect(portal?.textContent).toContain('1. Résumé exécutif (Executive Summary)');
    expect(portal?.textContent).toContain('2. Diagnostic et analyse des causes racines');
    expect(portal?.textContent).not.toContain('<!doctype html>');

    const refInput = portal?.querySelector('input[data-field="ref_bt"]') as HTMLInputElement | null;
    expect(refInput).not.toBeNull();
    expect(refInput?.value).toBe('');
  });

  it('persists draft JSON in localStorage, supports extra RCA rows, and restores saved draft', async () => {
    const intervention = {
      id: 99,
      num_bt: 'BT-2026-099',
      date_demande: '2026-11-12',
      code_machine: 'INJ-12',
      type_panne: 'Hydraulique',
      anomalie: 'Chute pression circuit principal',
      temps_arret: '02:10',
    };
    const machine = { id_machine_registered: 'INJ-12', designation: 'Presse à injecter 320T' };
    const showToast = vi.fn();

    await act(async () => {
      root = createRoot(container);
      root.render(
        <InterventionReportModal
          isOpen={true}
          onClose={() => {}}
          intervention={intervention}
          machine={machine}
          technicianName="Nabil Haddad"
          showToast={showToast}
        />
      );
    });

    const portal = document.body.querySelector('#gmao-report-print-portal')!;
    const summaryEl = portal.querySelector(
      'textarea[data-field="executive_summary"]'
    ) as HTMLTextAreaElement;
    const rootDetailEl = portal.querySelector(
      'textarea[data-field="root_cause_detail"]'
    ) as HTMLTextAreaElement;

    const nativeTextAreaValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    )!.set!;

    await act(async () => {
      nativeTextAreaValueSetter.call(summaryEl, 'Remise en service validée après purge circuit.');
      summaryEl.dispatchEvent(new Event('input', { bubbles: true }));
      nativeTextAreaValueSetter.call(rootDetailEl, 'Joint torique valve proportionnelle usé.');
      rootDetailEl.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Add an extra RCA diagnostic row
    const addRcaBtn = Array.from(portal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ajouter une ligne')
    )!;
    await act(async () => {
      addRcaBtn.click();
    });

    const extraCompEl = portal.querySelector(
      'textarea[data-field="rca_extra_3_component"]'
    ) as HTMLTextAreaElement | null;
    expect(extraCompEl).not.toBeNull();

    await act(async () => {
      nativeTextAreaValueSetter.call(extraCompEl, 'Filtre retour HP');
      extraCompEl!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Save draft
    const saveBtn = Array.from(portal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enregistrer brouillon')
    )!;
    await act(async () => {
      saveBtn.click();
    });

    const draftKey = getInterventionReportDraftKey(intervention);
    expect(draftKey).toBe('gmao_report_draft_BT-2026-099');
    const savedRaw = localStorage.getItem(draftKey);
    expect(savedRaw).not.toBeNull();
    const saved = JSON.parse(savedRaw!);
    expect(saved.fields.executive_summary).toBe('Remise en service validée après purge circuit.');
    expect(saved.fields.root_cause_detail).toBe('Joint torique valve proportionnelle usé.');
    expect(saved.extraRcaRows).toHaveLength(1);
    expect(saved.extraRcaRows[0].component).toBe('Filtre retour HP');
    expect(showToast).toHaveBeenCalledWith(
      'Brouillon du rapport technique enregistré.',
      'success'
    );

    // Unmount and remount to confirm draft reload
    await act(async () => {
      root?.unmount();
      root = createRoot(container);
      root.render(
        <InterventionReportModal
          isOpen={true}
          onClose={() => {}}
          intervention={intervention}
          machine={machine}
          technicianName="Nabil Haddad"
        />
      );
    });

    const reopenedPortal = document.body.querySelector('#gmao-report-print-portal')!;
    const reloadedSummary = reopenedPortal.querySelector(
      'textarea[data-field="executive_summary"]'
    ) as HTMLTextAreaElement;
    const reloadedExtra = reopenedPortal.querySelector(
      'textarea[data-field="rca_extra_3_component"]'
    ) as HTMLTextAreaElement;
    expect(reloadedSummary.value).toBe('Remise en service validée après purge circuit.');
    expect(reloadedExtra.value).toBe('Filtre retour HP');
  });

  it('scopes window.print() cleanly without throwing', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {
      expect(document.body.classList.contains('gmao-printing-technical-report')).toBe(true);
    });

    await act(async () => {
      root = createRoot(container);
      root.render(<InterventionReportModal isOpen={true} onClose={() => {}} />);
    });

    const portal = document.body.querySelector('#gmao-report-print-portal')!;
    const printBtn = Array.from(portal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Imprimer')
    )!;

    await act(async () => {
      printBtn.click();
    });

    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('enforces fail-closed RBAC inside AuthContext (blocks VIEWER & null user, allows TECHNICIEN)', async () => {
    const { default: AuthContext } = await import('../../context/AuthContext');

    // 1. Read-only VIEWER inside AuthContext cannot see Save button
    await act(async () => {
      root = createRoot(container);
      root.render(
        <AuthContext.Provider
          value={{ user: { id: 'u-viewer', username: 'viewer', role: 'VIEWER' } }}
        >
          <InterventionReportModal isOpen={true} onClose={() => {}} />
        </AuthContext.Provider>
      );
    });

    let portal = document.body.querySelector('#gmao-report-print-portal')!;
    let saveBtn = Array.from(portal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enregistrer brouillon')
    );
    expect(saveBtn).toBeUndefined();

    // 2. Unauthenticated null user inside AuthContext fails closed (no Save button)
    await act(async () => {
      root?.render(
        <AuthContext.Provider value={{ user: null }}>
          <InterventionReportModal isOpen={true} onClose={() => {}} />
        </AuthContext.Provider>
      );
    });

    portal = document.body.querySelector('#gmao-report-print-portal')!;
    saveBtn = Array.from(portal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enregistrer brouillon')
    );
    expect(saveBtn).toBeUndefined();

    // 3. Authorized TECHNICIEN inside AuthContext can see Save button
    await act(async () => {
      root?.render(
        <AuthContext.Provider
          value={{ user: { id: 'u-tech', username: 'tech1', role: 'TECHNICIEN' } }}
        >
          <InterventionReportModal isOpen={true} onClose={() => {}} />
        </AuthContext.Provider>
      );
    });

    portal = document.body.querySelector('#gmao-report-print-portal')!;
    saveBtn = Array.from(portal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enregistrer brouillon')
    );
    expect(saveBtn).toBeDefined();
  });

  it('prefills factual work done, spares (PDR), root cause, and ISO 14224 codes when present on BT', () => {
    const fields = buildInitialReportFields(
      {
        id: 'bt-77',
        num_bt: 'BT-2026-077',
        date_fin: '2026-11-15',
        code_machine: 'COMP-02',
        type_panne: 'Mécanique',
        anomalie: 'Vibration anormale palier',
        subsystem_code: 'ROT',
        failure_mode_code: 'VIB',
        failure_cause_code: 'WEA',
        maintenance_action_code: 'REP',
        action_realisee: 'Remplacement roulement 6205 et alignement laser',
        cause_racine: 'Défaut de lubrification prolongé',
        pieces_utilisees: [
          { ref: 'RLM-6205', designation: 'Roulement SKF 6205-2RS', quantite: 2 },
        ],
        temps_intervention_calc: '02:30',
        intervenant: 'Samir Khelifi',
      },
      { id_machine_registered: 'COMP-02', designation: 'Compresseur Vis 45kW' },
      'Samir Khelifi'
    );

    expect(fields.defect_nature).toBe(
      'Type Mécanique — Vibration anormale palier [ISO 14224: ROT / VIB / WEA / REP]'
    );
    expect(fields.action_repair_1).toBe('Remplacement roulement 6205 et alignement laser');
    expect(fields.action_repair_2).toBe('PDR : RLM-6205 — Roulement SKF 6205-2RS (×2)');
    expect(fields.root_cause_detail).toBe('Défaut de lubrification prolongé');
    // Unpopulated manual narrative fields remain empty
    expect(fields.executive_summary).toBe('');
    expect(fields.reco_1).toBe('');
  });

  it('shows empty-state hint before save and persists/reloads technical_report through SSOT handleSaveInterventionReport (F5 path)', async () => {
    const { useGmaoStore } = await import('../../store/useGmaoStore');
    const { default: AuthContext } = await import('../../context/AuthContext');

    const btRecord: any = {
      id: 'bt-ssot-1',
      num_bt: 'BT-2026-901',
      date_demande: '2026-11-20',
      code_machine: 'M-10',
      type_panne: 'Électrique',
      anomalie: 'Déclenchement variateur',
      action_realisee: 'Remplacement condensateur bus DC',
      statut: 'CLOTURE',
      intervenant: 'Youssef Amrani',
    };

    useGmaoStore.setState({ correctiveInterventions: [btRecord] });

    const adminAuth = { user: { id: 'u-admin', username: 'admin', role: 'ADMIN', name: 'Admin' } };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <AuthContext.Provider value={adminAuth}>
          <InterventionReportModal
            isOpen={true}
            onClose={() => {}}
            intervention={btRecord}
            machine={{ id_machine_registered: 'M-10', designation: 'Laminoir' }}
            technicianName="Youssef Amrani"
            onSaveReport={useGmaoStore.getState().handleSaveInterventionReport}
          />
        </AuthContext.Provider>
      );
    });

    const portal = document.body.querySelector('#gmao-report-print-portal')!;
    expect(portal.querySelector('[data-testid="report-empty-state-hint"]')).not.toBeNull();

    const summaryEl = portal.querySelector(
      'textarea[data-field="executive_summary"]'
    ) as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value'
    )!.set!;

    await act(async () => {
      setter.call(summaryEl, 'Variateur remis en service et testé en charge 100%.');
      summaryEl.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const saveBtn = Array.from(portal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enregistrer brouillon')
    )!;
    await act(async () => {
      saveBtn.click();
    });

    // Empty-state hint disappears once saved
    expect(portal.querySelector('[data-testid="report-empty-state-hint"]')).toBeNull();

    // Verify SSOT store holds technical_report
    const persistedBt = useGmaoStore
      .getState()
      .correctiveInterventions.find((i: any) => i.id === 'bt-ssot-1');
    expect(persistedBt?.technical_report?.fields?.executive_summary).toBe(
      'Variateur remis en service et testé en charge 100%.'
    );
    expect(persistedBt?.rapport_redige).toBe('OUI');

    // Simulate F5 reload: clear legacy localStorage draft key and remount modal from SSOT BT
    localStorage.removeItem(getInterventionReportDraftKey(btRecord));

    await act(async () => {
      root?.unmount();
      root = createRoot(container);
      root.render(
        <AuthContext.Provider value={adminAuth}>
          <InterventionReportModal
            isOpen={true}
            onClose={() => {}}
            intervention={persistedBt}
            machine={{ id_machine_registered: 'M-10', designation: 'Laminoir' }}
            technicianName="Youssef Amrani"
            onSaveReport={useGmaoStore.getState().handleSaveInterventionReport}
          />
        </AuthContext.Provider>
      );
    });

    const reopenedPortal = document.body.querySelector('#gmao-report-print-portal')!;
    expect(reopenedPortal.querySelector('[data-testid="report-empty-state-hint"]')).toBeNull();
    const reopenedSummary = reopenedPortal.querySelector(
      'textarea[data-field="executive_summary"]'
    ) as HTMLTextAreaElement;
    expect(reopenedSummary.value).toBe('Variateur remis en service et testé en charge 100%.');
  });

  it('surfaces present/missing badges and fail-closed RBAC discovery entry points in ClotureRapportsTab, InterventionLiveTab, and BtValidationReviewModal', async () => {
    const { default: AuthContext } = await import('../../context/AuthContext');
    const { default: ClotureRapportsTab } = await import(
      '../../presentation/pages/corrective/ClotureRapportsTab'
    );
    const { default: InterventionLiveTab } = await import(
      '../../presentation/pages/corrective/InterventionLiveTab'
    );
    const { default: BtValidationReviewModal } = await import(
      '../../presentation/pages/corrective/components/BtValidationReviewModal'
    );

    const btWithReport: any = {
      id: 'bt-1',
      num_bt: 'BT-001',
      code_machine: 'M-01',
      date_demande: '2026-11-20',
      anomalie: 'Fuite vérin',
      statut: 'CLOTURE',
      intervenant: 'Karim',
      technical_report: {
        fields: { executive_summary: 'Joint changé', ref_bt: 'BT-001' },
        extraRcaRows: [],
        updatedAt: '2026-11-20T12:00:00.000Z',
      },
    };
    const btWithoutReport: any = {
      id: 'bt-2',
      num_bt: 'BT-002',
      code_machine: 'M-02',
      date_demande: '2026-11-21',
      anomalie: 'Capteur HS',
      statut: 'CLOTURE',
      intervenant: 'Karim',
    };

    // 1. ClotureRapportsTab as ADMIN: shows both badges + post-close CTA + opens modal
    await act(async () => {
      root = createRoot(container);
      root.render(
        <AuthContext.Provider value={{ user: { id: 'u-admin', role: 'ADMIN', name: 'Admin' } }}>
          <ClotureRapportsTab
            interventions={[btWithReport, btWithoutReport]}
            machines={[{ id_machine_registered: 'M-01', designation: 'Presse 1' }]}
            lastClosedBtId="bt-2"
            onClearLastClosedBt={() => {}}
          />
        </AuthContext.Provider>
      );
    });

    expect(
      container.querySelector('[data-testid="cloture-post-close-report-banner"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="cloture-row-report-badge-BT-001"]')?.textContent
    ).toContain('Rapport OK');
    expect(
      container.querySelector('[data-testid="cloture-row-report-badge-BT-002"]')?.textContent
    ).toContain('Sans rapport');

    const openBtn = container.querySelector(
      '[data-testid="cloture-row-report-btn-BT-002"]'
    ) as HTMLButtonElement;
    expect(openBtn.disabled).toBe(false);

    // 2. ClotureRapportsTab as VIEWER: fail-closed on missing-report BT, read-only open allowed on saved report
    await act(async () => {
      root?.render(
        <AuthContext.Provider value={{ user: { id: 'u-view', role: 'VIEWER', name: 'Viewer' } }}>
          <ClotureRapportsTab
            interventions={[btWithReport, btWithoutReport]}
            machines={[]}
            lastClosedBtId="bt-2"
          />
        </AuthContext.Provider>
      );
    });

    expect(container.querySelector('[data-testid="cloture-post-close-report-banner"]')).toBeNull();
    const viewerMissingBtn = container.querySelector(
      '[data-testid="cloture-row-report-btn-BT-002"]'
    ) as HTMLButtonElement;
    const viewerPresentBtn = container.querySelector(
      '[data-testid="cloture-row-report-btn-BT-001"]'
    ) as HTMLButtonElement;
    expect(viewerMissingBtn.disabled).toBe(true);
    expect(viewerPresentBtn.disabled).toBe(false);

    // 3. InterventionLiveTab: visible for TECHNICIEN, hidden (fail-closed) for VIEWER
    const liveBt: any = {
      id: 'bt-live-1',
      num_bt: 'BT-LIVE-1',
      code_machine: 'M-01',
      anomalie: 'Surchauffe moteur',
      statut: 'EN_COURS',
      intervenant: 'Karim',
      technicien_matricule: 'TECH-1',
    };
    await act(async () => {
      root?.render(
        <AuthContext.Provider
          value={{
            user: {
              id: 'u-tech',
              role: 'TECHNICIEN',
              personnelId: 'TECH-1',
              name: 'Karim',
            },
          }}
        >
          <InterventionLiveTab
            interventions={[liveBt]}
            activeLiveId="bt-live-1"
            machines={[{ id_machine_registered: 'M-01', designation: 'Presse 1' } as any]}
            technicians={[{ id_technician: 'TECH-1', nom: 'Karim' } as any]}
          />
        </AuthContext.Provider>
      );
    });
    expect(
      container.querySelector('[data-testid="live-open-technical-report-btn"]')
    ).not.toBeNull();

    await act(async () => {
      root?.render(
        <AuthContext.Provider value={{ user: { id: 'u-view', role: 'VIEWER', name: 'Viewer' } }}>
          <InterventionLiveTab
            interventions={[liveBt]}
            activeLiveId="bt-live-1"
            machines={[{ id_machine_registered: 'M-01', designation: 'Presse 1' } as any]}
            technicians={[]}
          />
        </AuthContext.Provider>
      );
    });
    expect(container.querySelector('[data-testid="live-open-technical-report-btn"]')).toBeNull();

    // 4. BtValidationReviewModal: visible for ADMIN, hidden (fail-closed) for VIEWER
    await act(async () => {
      root?.render(
        <AuthContext.Provider value={{ user: { id: 'u-admin', role: 'ADMIN', name: 'Admin' } }}>
          <BtValidationReviewModal
            reviewModalBt={liveBt}
            setReviewModalBt={() => {}}
            resolveTechNom={() => 'Karim'}
            reviewReconciliation={{ alerts: [], matched: [], missing: [], extra: [] }}
            reviewNature="DEPANNAGE"
            setReviewNature={() => {}}
            reviewActionRealisee="Nettoyage ventilateur"
            setReviewActionRealisee={() => {}}
            reviewPieces={[]}
            setReviewPieces={() => {}}
            stockItems={[]}
            reviewSkipStockDeduction={false}
            setReviewSkipStockDeduction={() => {}}
            sortiesExterne={[]}
            handleMarkSortieReturned={() => {}}
            reviewNote=""
            setReviewNote={() => {}}
            handleReviewDecision={() => {}}
          />
        </AuthContext.Provider>
      );
    });
    expect(
      container.querySelector('[data-testid="review-open-technical-report-btn"]')
    ).not.toBeNull();

    await act(async () => {
      root?.render(
        <AuthContext.Provider value={{ user: { id: 'u-view', role: 'VIEWER', name: 'Viewer' } }}>
          <BtValidationReviewModal
            reviewModalBt={liveBt}
            setReviewModalBt={() => {}}
            resolveTechNom={() => 'Karim'}
            reviewReconciliation={{ alerts: [], matched: [], missing: [], extra: [] }}
            reviewNature="DEPANNAGE"
            setReviewNature={() => {}}
            reviewActionRealisee="Nettoyage ventilateur"
            setReviewActionRealisee={() => {}}
            reviewPieces={[]}
            setReviewPieces={() => {}}
            stockItems={[]}
            reviewSkipStockDeduction={false}
            setReviewSkipStockDeduction={() => {}}
            sortiesExterne={[]}
            handleMarkSortieReturned={() => {}}
            reviewNote=""
            setReviewNote={() => {}}
            handleReviewDecision={() => {}}
          />
        </AuthContext.Provider>
      );
    });
    expect(container.querySelector('[data-testid="review-open-technical-report-btn"]')).toBeNull();
  });
});
