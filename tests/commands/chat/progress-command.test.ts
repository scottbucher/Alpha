import { Collection, Locale } from 'discord.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProgressCommand } from '../../../src/commands/chat/index.js';
import { ChatCommandMetadata } from '../../../src/commands/index.js';
import { EventData } from '../../../src/models/internal-models.js';
import { ClientUtils, ExperienceUtils, InteractionUtils } from '../../../src/utils/index.js';
import {
    createMockCommandInteraction,
    createMockEntityManager,
    createMockGuildData,
    createMockGuildMember,
} from '../../helpers/test-mocks.js';

describe('ProgressCommand', () => {
    let command: ProgressCommand;
    let mockEm: any;
    let mockGuildData: any;
    let mockGuildUserData: any;
    let mockMember: any;
    let mockIntr: any;

    beforeEach(() => {
        command = new ProgressCommand();
        mockEm = createMockEntityManager();
        mockGuildData = createMockGuildData('guilddata123', 'guild123');
        mockGuildUserData = {
            userDiscordId: 'user123',
            guildDiscordId: 'guild123',
            experience: 0,
        };
        mockMember = createMockGuildMember('user123', 'TestUser', {
            premiumSince: null,
        });
        mockIntr = createMockCommandInteraction({
            commandName: 'progress',
            guild: {
                id: 'guild123',
                name: 'Test Guild',
                afkChannelId: 'afk-channel',
            },
        });

        ExperienceUtils.setMultiplierCache('guild123', 1);
        vi.spyOn(ClientUtils, 'getGuildMember').mockResolvedValue(mockMember);
        vi.spyOn(InteractionUtils, 'send').mockResolvedValue(undefined as any);
    });

    afterEach(() => {
        ExperienceUtils.clearMultiplierCache();
        vi.restoreAllMocks();
    });

    it('should register metadata for /progress with level option', () => {
        expect(ChatCommandMetadata.PROGRESS.name).toBe('progress');
        expect(ChatCommandMetadata.PROGRESS.dm_permission).toBe(false);
        expect(ChatCommandMetadata.PROGRESS.options).toHaveLength(1);
        expect(ChatCommandMetadata.PROGRESS.options[0].name).toBe('level');
    });

    it('should calculate remaining XP, solo voice minutes, and average text messages', async () => {
        mockIntr.options.getInteger.mockReturnValue(2);
        const data = new EventData(
            Locale.EnglishUS,
            Locale.EnglishUS,
            mockEm,
            mockGuildData,
            undefined,
            mockGuildUserData
        );

        await command.execute(mockIntr, data);

        expect(InteractionUtils.send).toHaveBeenCalledTimes(1);
        const sentEmbed = vi.mocked(InteractionUtils.send).mock.calls[0][1] as any;
        const fields = sentEmbed.data.fields;

        expect(sentEmbed.data.title).toBe("TestUser's Progress to Level 2");
        expect(fields.find((f: any) => f.name === 'Current Level')?.value).toBe('0');
        expect(fields.find((f: any) => f.name === 'Target Level')?.value).toBe('2');
        expect(fields.find((f: any) => f.name === 'XP Needed')?.value).toBe(
            '**255** XP (0 / 255 XP)'
        );
        expect(fields.find((f: any) => f.name === 'Current XP Multiplier')?.value).toBe('1x');
        expect(fields.find((f: any) => f.name === 'Estimated Voice Chat Time')?.value).toBe(
            '**51** minutes (at **5** XP/min solo)'
        );
        expect(fields.find((f: any) => f.name === 'Estimated Text Messages (Average)')?.value).toBe(
            '**13** messages (~**20** XP/msg avg)'
        );
    });

    it('should apply Nitro server boost to voice minutes and average text messages', async () => {
        mockMember.premiumSince = new Date('2023-01-01');
        mockIntr.options.getInteger.mockReturnValue(5);
        const data = new EventData(
            Locale.EnglishUS,
            Locale.EnglishUS,
            mockEm,
            mockGuildData,
            undefined,
            mockGuildUserData
        );

        await command.execute(mockIntr, data);

        const sentEmbed = vi.mocked(InteractionUtils.send).mock.calls[0][1] as any;
        const fields = sentEmbed.data.fields;

        expect(fields.find((f: any) => f.name === 'XP Needed')?.value).toBe(
            '**1,150** XP (0 / 1,150 XP)'
        );
        expect(fields.find((f: any) => f.name === 'Current XP Multiplier')?.value).toBe(
            '- Total: **1.2x**\n - Nitro XP Boost: 20%'
        );
        expect(fields.find((f: any) => f.name === 'Estimated Voice Chat Time')?.value).toBe(
            '**192** minutes (3 hours, 12 minutes) (at **6** XP/min solo)'
        );
        expect(fields.find((f: any) => f.name === 'Estimated Text Messages (Average)')?.value).toBe(
            '**48** messages (~**24** XP/msg avg)'
        );
    });

    it('should use non-AFK voice channel member count and combine event + Nitro boost once', async () => {
        mockMember.premiumSince = new Date('2023-01-01');
        ExperienceUtils.setMultiplierCache('guild123', 2);

        const voiceMembers = new Collection<string, any>([
            ['user123', { user: { bot: false } }],
            ['user456', { user: { bot: false } }],
            ['user789', { user: { bot: false } }],
            ['bot999', { user: { bot: true } }],
        ]);
        mockMember.voice = {
            channel: {
                id: 'voice-1',
                members: voiceMembers,
            },
        };
        mockIntr.options.getInteger.mockReturnValue(5);

        const data = new EventData(
            Locale.EnglishUS,
            Locale.EnglishUS,
            mockEm,
            mockGuildData,
            undefined,
            mockGuildUserData
        );

        await command.execute(mockIntr, data);

        const sentEmbed = vi.mocked(InteractionUtils.send).mock.calls[0][1] as any;
        const fields = sentEmbed.data.fields;

        expect(fields.find((f: any) => f.name === 'Current XP Multiplier')?.value).toBe(
            '- Total: **2.4x**\n - Event Multiplier: 2x\n - Nitro XP Boost: 20%'
        );
        // Base voice XP with 3 humans = 5 + 3 = 8; 8 * 2.4 = 19.2 -> 19 XP/min; ceil(1150 / 19) = 61 mins
        expect(fields.find((f: any) => f.name === 'Estimated Voice Chat Time')?.value).toBe(
            '**61** minutes (1 hour, 1 minute) (at **19** XP/min with 3 in voice)'
        );
        // Average message XP = 20 * 2.4 = 48 XP/msg; ceil(1150 / 48) = 24 messages
        expect(fields.find((f: any) => f.name === 'Estimated Text Messages (Average)')?.value).toBe(
            '**24** messages (~**48** XP/msg avg)'
        );
    });

    it('should fall back to solo voice rate when user is in the AFK channel', async () => {
        const voiceMembers = new Collection<string, any>([
            ['user123', { user: { bot: false } }],
            ['user456', { user: { bot: false } }],
            ['user789', { user: { bot: false } }],
        ]);
        mockMember.voice = {
            channel: {
                id: 'afk-channel',
                members: voiceMembers,
            },
        };
        mockIntr.options.getInteger.mockReturnValue(1);

        const data = new EventData(
            Locale.EnglishUS,
            Locale.EnglishUS,
            mockEm,
            mockGuildData,
            undefined,
            mockGuildUserData
        );

        await command.execute(mockIntr, data);

        const sentEmbed = vi.mocked(InteractionUtils.send).mock.calls[0][1] as any;
        const fields = sentEmbed.data.fields;

        expect(fields.find((f: any) => f.name === 'Estimated Voice Chat Time')?.value).toBe(
            '**20** minutes (at **5** XP/min solo)'
        );
    });

    it('should show 0 remaining when user has already reached the target level', async () => {
        mockGuildUserData.experience = 500;
        mockIntr.options.getInteger.mockReturnValue(2);

        const data = new EventData(
            Locale.EnglishUS,
            Locale.EnglishUS,
            mockEm,
            mockGuildData,
            undefined,
            mockGuildUserData
        );

        await command.execute(mockIntr, data);

        const sentEmbed = vi.mocked(InteractionUtils.send).mock.calls[0][1] as any;
        const fields = sentEmbed.data.fields;

        expect(fields.find((f: any) => f.name === 'Current Level')?.value).toBe('3');
        expect(fields.find((f: any) => f.name === 'XP Needed')?.value).toBe(
            '**0** XP (Already reached level **2**! 500 / 255 XP)'
        );
        expect(fields.find((f: any) => f.name === 'Estimated Voice Chat Time')?.value).toBe(
            '**0** minutes (at **5** XP/min solo)'
        );
        expect(fields.find((f: any) => f.name === 'Estimated Text Messages (Average)')?.value).toBe(
            '**0** messages (~**20** XP/msg avg)'
        );
    });

    it('should default to the next level when no level option is provided', async () => {
        mockGuildUserData.experience = 100;
        mockIntr.options.getInteger.mockReturnValue(null);

        const data = new EventData(
            Locale.EnglishUS,
            Locale.EnglishUS,
            mockEm,
            mockGuildData,
            undefined,
            mockGuildUserData
        );

        await command.execute(mockIntr, data);

        const sentEmbed = vi.mocked(InteractionUtils.send).mock.calls[0][1] as any;
        const fields = sentEmbed.data.fields;

        expect(sentEmbed.data.title).toBe("TestUser's Progress to Level 2");
        expect(fields.find((f: any) => f.name === 'XP Needed')?.value).toBe(
            '**155** XP (100 / 255 XP)'
        );
        expect(fields.find((f: any) => f.name === 'Estimated Voice Chat Time')?.value).toBe(
            '**31** minutes (at **5** XP/min solo)'
        );
        expect(fields.find((f: any) => f.name === 'Estimated Text Messages (Average)')?.value).toBe(
            '**8** messages (~**20** XP/msg avg)'
        );
    });

    it('should return validation error for non-positive target level', async () => {
        mockIntr.options.getInteger.mockReturnValue(0);

        const data = new EventData(
            Locale.EnglishUS,
            Locale.EnglishUS,
            mockEm,
            mockGuildData,
            undefined,
            mockGuildUserData
        );

        await command.execute(mockIntr, data);

        const sentEmbed = vi.mocked(InteractionUtils.send).mock.calls[0][1] as any;
        expect(sentEmbed.data.description).toBe('Please enter a valid level greater than 0!');
    });
});
