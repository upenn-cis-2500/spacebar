/*
	Spacebar: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2023 Spacebar and Spacebar Contributors
	
	This program is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published
	by the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.
	
	This program is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.
	
	You should have received a copy of the GNU Affero General Public License
	along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { ChannelPermissionOverwriteType } from "@spacebar/schemas";
import { ChannelFlags } from "./ChannelFlags";
import { Permissions } from "./Permissions";

interface VisibilityChannel {
    id: string;
    guild_id?: string | null;
    flags?: number | null;
    permission_overwrites?: unknown;
}

/**
 * Discord never shows users the channels they lack VIEW_CHANNEL on. Bots still
 * receive them over the gateway, but obfuscated: the name becomes "___hidden___",
 * the CHANNEL_OBFUSCATED flag (1 << 17) is set, and the only overwrite is one
 * denying VIEW_CHANNEL for @everyone.
 * https://docs.discord.com/developers/change-log#channel-obfuscation-is-now-live-for-all-bots
 */
export function obfuscateChannel<T extends VisibilityChannel>(channel: T): T {
    const json = (typeof (channel as { toJSON?: () => T }).toJSON === "function" ? (channel as unknown as { toJSON: () => T }).toJSON() : { ...channel }) as T;
    const guild_id = (json.guild_id ?? channel.guild_id) as string;
    return {
        ...json,
        name: "___hidden___",
        topic: null,
        last_message_id: null,
        last_pin_timestamp: null,
        icon: null,
        nsfw: false,
        flags: Number(BigInt(json.flags ?? 0) | ChannelFlags.FLAGS.OBFUSCATED),
        permission_overwrites: [
            {
                id: guild_id,
                type: ChannelPermissionOverwriteType.role,
                allow: "0",
                deny: Permissions.FLAGS.VIEW_CHANNEL.toString(),
            },
        ],
    };
}

/**
 * Applies Discord's channel visibility rules to a guild's channel list:
 * channels the viewer can't see are dropped for users and obfuscated for bots.
 */
export function applyChannelVisibility<T extends VisibilityChannel>(channels: T[], canView: (channel: T) => boolean, isBot: boolean): T[] {
    const result: T[] = [];
    for (const channel of channels) {
        if (canView(channel)) result.push(channel);
        else if (isBot) result.push(obfuscateChannel(channel));
    }
    return result;
}
