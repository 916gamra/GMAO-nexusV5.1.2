import { type MachineId } from '../../core/types/PhysicalUnits';

export type IluoProficiencyLevel = 0 | 1 | 2 | 3 | 4; // 3 = Autonomous (U), 4 = Master Trainer (O)

export interface TechnicianCompetencyRow {
  readonly technicianId: string;
  readonly technicianName: string;
  readonly activeInPlant: boolean;
  readonly levelsBySkillCode: Readonly<Record<string, IluoProficiencyLevel>>;
}

export interface CriticalMachineSkillRequirement {
  readonly machineId: MachineId;
  readonly machineName: string;
  readonly criticality: 'A' | 'B' | 'C';
  readonly requiredSkillCodes: readonly string[];
}

export interface CrossTrainingPair {
  readonly skillCode: string;
  readonly currentBusFactor: number;
  readonly severity: 'ZERO_COVERAGE_EMERGENCY' | 'SINGLE_POINT_OF_FAILURE';
  readonly mentorTechnicianId: string | null;
  readonly traineeTechnicianId: string | null;
}

export interface PlantPolyvalenceReport {
  readonly machineId: MachineId;
  readonly machineName: string;
  readonly minimumBusFactor: number;
  readonly isAtHumanRisk: boolean;
  readonly trainingRecommendations: readonly CrossTrainingPair[];
}

export class PolyvalenceBusFactorEngine {
  public static readonly AUTONOMOUS_THRESHOLD: IluoProficiencyLevel = 3;

  public static analyzePlantRisks(
    technicians: readonly TechnicianCompetencyRow[],
    machines: readonly CriticalMachineSkillRequirement[]
  ): readonly PlantPolyvalenceReport[] {
    const activeTechs = technicians.filter((t) => t.activeInPlant);

    return machines.map((mac) => {
      let minBusFactor = Number.POSITIVE_INFINITY;
      const recommendations: CrossTrainingPair[] = [];

      for (const skill of mac.requiredSkillCodes) {
        const qualified = activeTechs.filter(
          (t) => (t.levelsBySkillCode[skill] ?? 0) >= this.AUTONOMOUS_THRESHOLD
        );
        const busFactor = qualified.length;
        if (busFactor < minBusFactor) {
          minBusFactor = busFactor;
        }

        // الآلة الحرجة A/B تتطلب على الأقل فنيَّين مستقلَّين (Bus Factor >= 2) لتغطية الورديات والإجازات
        const minRequiredTechs = mac.criticality === 'C' ? 1 : 2;
        if (busFactor < minRequiredTechs) {
          // اختيار أعلى خبير كمدرب (Level 4 أو 3)
          const mentor =
            [...qualified].sort(
              (a, b) => (b.levelsBySkillCode[skill] ?? 0) - (a.levelsBySkillCode[skill] ?? 0)
            )[0] ?? null;

          // اختيار أقرب فني قابل للتأهيل السريع (Level 2 ثم Level 1)
          const bestTrainee =
            [...activeTechs]
              .filter((t) => (t.levelsBySkillCode[skill] ?? 0) < this.AUTONOMOUS_THRESHOLD)
              .sort(
                (a, b) => (b.levelsBySkillCode[skill] ?? 0) - (a.levelsBySkillCode[skill] ?? 0)
              )[0] ?? null;

          recommendations.push({
            skillCode: skill,
            currentBusFactor: busFactor,
            severity: busFactor === 0 ? 'ZERO_COVERAGE_EMERGENCY' : 'SINGLE_POINT_OF_FAILURE',
            mentorTechnicianId: mentor?.technicianId ?? null,
            traineeTechnicianId: bestTrainee?.technicianId ?? null,
          });
        }
      }

      const normalizedMin = Number.isFinite(minBusFactor) ? minBusFactor : 0;
      return {
        machineId: mac.machineId,
        machineName: mac.machineName,
        minimumBusFactor: normalizedMin,
        isAtHumanRisk: recommendations.length > 0,
        trainingRecommendations: recommendations,
      };
    });
  }
}
