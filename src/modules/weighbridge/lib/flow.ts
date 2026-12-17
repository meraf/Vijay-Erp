import type { TransactionStatus, VerificationStatus } from './constants';

/** What the gate console shows. `stepNo` is the number on the stepper (1 Start ... 6 Review and close). */
export type ConsoleStep = 'start' | 'arrival' | 'verify_arrival' | 'loading' | 'departure' | 'verify_departure' | 'review' | 'closed' | 'cancelled';
export const STEP_NUMBER: Record<ConsoleStep, number> = { start: 1, arrival: 2, verify_arrival: 3, loading: 4, departure: 5, verify_departure: 5, review: 6, closed: 6, cancelled: 6 };

export interface FlowInput {
  status: TransactionStatus | null;
  arrival: { verification: VerificationStatus } | null;
  departure: { verification: VerificationStatus } | null;
  /** The operator has chosen to capture the departure pass (the vehicle is on the scale again). */
  departureRequested?: boolean;
}

/** The single place that decides which console screen applies. Pure, so it is unit-tested. */
export function deriveStep({ status, arrival, departure, departureRequested = false }: FlowInput): ConsoleStep {
  if (!status) return 'start';
  switch (status) {
    case 'open': return 'arrival';
    case 'arrival_done':
      if (arrival?.verification === 'pending') return 'verify_arrival';
      return departureRequested ? 'departure' : 'loading';
    case 'departure_done': return departure?.verification === 'pending' ? 'verify_departure' : 'review';
    case 'closed': return 'closed';
    case 'cancelled': return 'cancelled';
  }
}
