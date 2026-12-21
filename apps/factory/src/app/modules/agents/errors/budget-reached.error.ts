export class BudgetReachedError extends Error {
  constructor() {
    super('The job budget is used up');
    this.name = 'BudgetReachedError';
  }
}
