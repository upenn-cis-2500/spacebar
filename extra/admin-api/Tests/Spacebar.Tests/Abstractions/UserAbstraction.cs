using Spacebar.Sdk.Core;

namespace Spacebar.Tests.Abstractions;

public class UserAbstraction(Config _config, SpacebarClientProviderService _clientProvider) {
    public async Task<AuthenticatedSpacebarClient> GetFreshUser(bool withAutojoinGuilds = false) {
        var ua = await _clientProvider.GetUnauthenticatedClientAsync(_config.TestInstance);
        var tokenResponse = await ua.RegisterAsync(new() {
            Email = $"{Guid.NewGuid().ToString()}@{Guid.NewGuid().ToString()}.tld",
            Username = Guid.NewGuid().ToString()[..32],
            Password = Guid.NewGuid().ToString(),
            DateOfBirth = new(),
            Consent = true
        });
        var client = await _clientProvider.GetAuthenticatedClientAsync(_config.TestInstance, tokenResponse.Token);

        if (!withAutojoinGuilds) {
            await Task.Delay(1000);
            var leaves = (await client.GetJoinedGuilds()).Select(x => client.GetGuild(x.Id).LeaveAsync()).ToList();
            await Task.WhenAll(leaves);
            await Task.Delay(1000);
        }

        return client;
    }

    // Test classes run in parallel, so the shared user must be created exactly once:
    // a plain `??=` let each class register its own "shared" user, and a class's guild
    // could then belong to a different user than the one the static field returned.
    private static AuthenticatedSpacebarClient? _authenticatedSpacebarClient;
    private static readonly SemaphoreSlim SharedUserLock = new(1, 1);
    public async Task<AuthenticatedSpacebarClient> GetSharedUser() {
        if (_authenticatedSpacebarClient is not null) return _authenticatedSpacebarClient;
        await SharedUserLock.WaitAsync();
        try {
            return _authenticatedSpacebarClient ??= await GetFreshUser(true);
        }
        finally {
            SharedUserLock.Release();
        }
    }
}