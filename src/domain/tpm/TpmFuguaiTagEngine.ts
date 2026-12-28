import { type MachineId, type WorkOrderId } from '../../core/types/PhysicalUnits';

export type FuguaiTagColor =
  | 'WHITE_OPERATOR_AUTONOMOUS'   // يعالجها مشغل الآلة بنفسه (تنظيف، شد برغي ظاهر، تزييت)
  | 'RED_MAINTENANCE_SPECIALIST'; // تتطلب تدخل ورشة الصيانة (كهرباء، ميكانيك دقيق، هيدروليك)

export type AnomalyCategory =
  | 'FLUID_LEAK'
  | 'ABNORMAL_NOISE_VIBRATION'
  | 'LOOSE_FASTENER'
  | 'CONTAMINATION_SOURCE'
  | 'HARD_TO_ACCESS_AREA'
  | 'SAFETY_GUARD_DEFECT';

export type FuguaiTagRecord =
  | {
      readonly status: 'OPEN';
      readonly tagId: string;
      readonly machineId: MachineId;
      readonly color: FuguaiTagColor;
      readonly category: AnomalyCategory;
      readonly description: string;
      readonly reportedById: string;
      readonly openedAtEpochMs: number;
    }
  | {
      readonly status: 'ESCALATED_TO_BT';
      readonly tagId: string;
      readonly machineId: MachineId;
      readonly color: 'RED_MAINTENANCE_SPECIALIST';
      readonly category: AnomalyCategory;
      readonly description: string;
      readonly reportedById: string;
      readonly openedAtEpochMs: number;
      readonly escalatedAtEpochMs: number;
      readonly linkedWorkOrderId: WorkOrderId;
    }
  | {
      readonly status: 'RESOLVED';
      readonly tagId: string;
      readonly machineId: MachineId;
      readonly color: FuguaiTagColor;
      readonly category: AnomalyCategory;
      readonly description: string;
      readonly reportedById: string;
      readonly openedAtEpochMs: number;
      readonly resolvedAtEpochMs: number;
      readonly resolvedById: string;
      readonly rootCountermeasure: string;
    };

export class TpmFuguaiTagEngine {
  /** تصعيد بطاقة بيضاء اكتشف المشغل أنها أعمق من صلاحيته إلى بطاقة حمراء وأمر عمل رسمي */
  public static escalateToRedWorkOrder(
    tag: FuguaiTagRecord,
    linkedWorkOrderId: WorkOrderId,
    nowEpochMs: number
  ): FuguaiTagRecord {
    if (tag.status !== 'OPEN') {
      throw new Error(`ILLEGAL_FUGUAI_TRANSITION: cannot escalate from ${tag.status}`);
    }
    if (nowEpochMs < tag.openedAtEpochMs) {
      throw new Error('CLOCK_ROLLBACK_ON_ESCALATION');
    }

    return {
      status: 'ESCALATED_TO_BT',
      tagId: tag.tagId,
      machineId: tag.machineId,
      color: 'RED_MAINTENANCE_SPECIALIST',
      category: tag.category,
      description: tag.description,
      reportedById: tag.reportedById,
      openedAtEpochMs: tag.openedAtEpochMs,
      escalatedAtEpochMs: nowEpochMs,
      linkedWorkOrderId,
    };
  }

  /** إغلاق البطاقة مع إلزامية توثيق الإجراء المانع لتكرار الشذوذ */
  public static resolveTag(
    tag: FuguaiTagRecord,
    resolvedById: string,
    rootCountermeasure: string,
    nowEpochMs: number
  ): FuguaiTagRecord {
    if (tag.status === 'RESOLVED') {
      throw new Error('TAG_ALREADY_RESOLVED');
    }
    const cleanMeasure = rootCountermeasure.trim();
    if (cleanMeasure.length < 5) {
      throw new Error('COUNTERMEASURE_TOO_SHORT');
    }
    if (nowEpochMs < tag.openedAtEpochMs) {
      throw new Error('CLOCK_ROLLBACK_ON_RESOLVE');
    }

    return {
      status: 'RESOLVED',
      tagId: tag.tagId,
      machineId: tag.machineId,
      color: tag.color,
      category: tag.category,
      description: tag.description,
      reportedById: tag.reportedById,
      openedAtEpochMs: tag.openedAtEpochMs,
      resolvedAtEpochMs: nowEpochMs,
      resolvedById,
      rootCountermeasure: cleanMeasure,
    };
  }
}
