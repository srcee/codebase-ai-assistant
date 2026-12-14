import { readBadRequestMessage } from './read-bad-request-message';

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 400 });

describe('readBadRequestMessage', () => {
  it('returns the message of the API', async () => {
    await expect(
      readBadRequestMessage(json({ message: 'The pattern is not valid.' })),
    ).resolves.toBe('The pattern is not valid.');
  });

  it('joins a list of validation messages', async () => {
    await expect(
      readBadRequestMessage(json({ message: ['a is wrong', 'b is wrong'] })),
    ).resolves.toBe('a is wrong; b is wrong');
  });

  it('keeps it on one line and short', async () => {
    const message = await readBadRequestMessage(
      json({ message: `line\none ${'x'.repeat(400)}` }),
    );

    expect(message).toHaveLength(300);
    expect(message).not.toContain('\n');
  });

  it.each([
    ['a body that is not JSON', new Response('nope', { status: 400 })],
    ['no message', json({})],
    ['an empty message', json({ message: '  ' })],
    ['a message that is not text', json({ message: { nested: true } })],
    ['null', json(null)],
  ])('returns nothing for %s', async (_label, response) => {
    await expect(readBadRequestMessage(response)).resolves.toBeUndefined();
  });
});
