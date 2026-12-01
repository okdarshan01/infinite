import { CalculationSession } from './calculation-session';
import type { CalculationRequest } from './calculation-session';

const calculation = new CalculationSession();
self.addEventListener('message', (event: MessageEvent<CalculationRequest>) => {
  self.postMessage(calculation.calculate(event.data));
});
