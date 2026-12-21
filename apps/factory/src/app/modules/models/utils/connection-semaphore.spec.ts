import { ConnectionSemaphore } from './connection-semaphore';

describe('ConnectionSemaphore', () => {
  it('never lets more than the limit hold a slot at once', async () => {
    const semaphore = new ConnectionSemaphore(2);
    let running = 0;
    let peak = 0;
    const task = async () => {
      const release = await semaphore.acquire();
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      release();
    };

    await Promise.all(Array.from({ length: 8 }, task));

    expect(peak).toBe(2);
  });

  it('hands a freed slot to the longest waiter and ignores a double release', async () => {
    const semaphore = new ConnectionSemaphore(1);
    const order: string[] = [];
    const first = await semaphore.acquire();
    const second = semaphore.acquire().then((release) => {
      order.push('second');
      return release;
    });
    const third = semaphore.acquire().then((release) => {
      order.push('third');
      return release;
    });

    first();
    first();
    (await second)();
    (await third)();

    expect(order).toEqual(['second', 'third']);
  });
});
