import { remoteUrlFor } from './remote-url';

describe('remoteUrlFor', () => {
  it('builds an HTTPS clone URL without credentials', () => {
    expect(remoteUrlFor({ webUrl: 'https://github.com' }, 'acme', 'app')).toBe(
      'https://github.com/acme/app.git',
    );
    expect(
      remoteUrlFor({ webUrl: 'https://github.tools.sap/' }, 'acme', 'app.v2'),
    ).toBe('https://github.tools.sap/acme/app.v2.git');
  });

  it.each([
    ['..', 'app'],
    ['acme', '..'],
    ['ac/me', 'app'],
    ['acme', 'app?x=1'],
    ['', 'app'],
  ])('refuses owner %j and repo %j', (owner, repo) => {
    expect(() =>
      remoteUrlFor({ webUrl: 'https://github.com' }, owner, repo),
    ).toThrow('Invalid git path');
  });
});
