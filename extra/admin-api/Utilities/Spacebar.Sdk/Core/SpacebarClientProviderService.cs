using ArcaneLibs.Collections;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Spacebar.Sdk.Core;

public class SpacebarClientProviderService(ILogger<SpacebarClientProviderService> logger, IServiceProvider serviceProvider, SpacebarClientWellKnownResolverService clientWellKnownResolver) {
    private static readonly SemaphoreCache<UnauthenticatedSpacebarClient> UnauthenticatedClientCache = new();
    private static readonly SemaphoreCache<AuthenticatedSpacebarClient> AuthenticatedClientCache = new();

    public async Task<UnauthenticatedSpacebarClient> GetUnauthenticatedClientAsync(string serverName) {
        return await UnauthenticatedClientCache.GetOrAdd(serverName, async () => {
            logger.LogInformation("Creating a new unauthenticated client for {serverName}!", serverName);
            var clientLogger = serviceProvider.GetRequiredService<ILogger<UnauthenticatedSpacebarClient>>();
            var wellKnown = await clientWellKnownResolver.ResolveClientWellKnown(serverName);
            return new UnauthenticatedSpacebarClient(clientLogger, wellKnown);
        });
    }
    
    public async Task<AuthenticatedSpacebarClient> GetAuthenticatedClientAsync(string serverName, string accessToken) {
        // Cache per user, not just per server: keyed on serverName alone, every token after
        // the first got the first user's client, so "fresh" test users all shared one
        // gateway connection, and one test's Disconnect() aborted another test's socket.
        return await AuthenticatedClientCache.GetOrAdd($"{serverName}\n{accessToken}", async () => {
            logger.LogInformation("Creating a new authenticated client for {serverName}!", serverName);
            var clientLogger = serviceProvider.GetRequiredService<ILogger<AuthenticatedSpacebarClient>>();
            var wellKnown = await clientWellKnownResolver.ResolveClientWellKnown(serverName);
            return new AuthenticatedSpacebarClient(clientLogger, serviceProvider, wellKnown, accessToken);
        });
    }
}