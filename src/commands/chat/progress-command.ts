import { ChatInputCommandInteraction, PermissionsString } from 'discord.js';

import { EventDataType } from '../../enums/index.js';
import { Language } from '../../models/enum-helpers/index.js';
import { EventData } from '../../models/internal-models.js';
import { Lang } from '../../services/index.js';
import { ClientUtils, ExperienceUtils, FormatUtils, InteractionUtils } from '../../utils/index.js';
import { Command, CommandDeferType } from '../index.js';

export class ProgressCommand implements Command {
    public names: string[] = [Lang.getRef('commands', 'chatCommands.progress', Language.Default)];
    public deferType: CommandDeferType = CommandDeferType.PUBLIC;
    public requireEventData: EventDataType[] = [EventDataType.GUILD_USER_DATA];
    public requireClientPerms: PermissionsString[] = [];

    public async execute(intr: ChatInputCommandInteraction, data: EventData): Promise<void> {
        let rawTargetLevel = intr.options.getInteger(
            Lang.getRef('commands', 'arguments.level', Language.Default)
        );
        if (rawTargetLevel !== null && (!Number.isInteger(rawTargetLevel) || rawTargetLevel < 1)) {
            await InteractionUtils.send(
                intr,
                Lang.getErrorEmbed('validation', 'errorEmbeds.invalidLevel', data.lang)
            );
            return;
        }

        let currentXp = data.guildUserData.experience;
        let currentLevel = ExperienceUtils.getLevelFromXp(currentXp);
        let targetLevel = rawTargetLevel ?? currentLevel + 1;
        let targetXp = ExperienceUtils.getTotalXpForLevel(targetLevel);
        let remainingXp = Math.max(0, targetXp - currentXp);

        let member = await ClientUtils.getGuildMember(intr.guild, intr.user.id);
        let voiceChannel = member?.voice?.channel;
        let isInValidVoiceChannel = Boolean(
            voiceChannel && voiceChannel.id !== intr.guild.afkChannelId
        );
        let numberOfVoiceMembers = isInValidVoiceChannel
            ? Math.max(
                  1,
                  voiceChannel.members.filter(channelMember => !channelMember.user.bot).size
              )
            : 1;

        let guildMultiplier = await ExperienceUtils.getXpMultiplier(data.guildData);
        let multiplierBreakdown = await ExperienceUtils.getXpMultiplierBreakdownForGuildMember(
            member,
            data.guildData
        );

        let voiceXpPerMinute = ExperienceUtils.generateVoiceXp(
            member,
            numberOfVoiceMembers,
            1,
            guildMultiplier
        );
        let averageMessageXp = ExperienceUtils.getAverageMessageXp(member, guildMultiplier);

        let voiceMinutes =
            remainingXp === 0
                ? 0
                : voiceXpPerMinute > 0
                  ? Math.ceil(remainingXp / voiceXpPerMinute)
                  : null;
        let averageMessages =
            remainingXp === 0
                ? 0
                : averageMessageXp > 0
                  ? Math.ceil(remainingXp / averageMessageXp)
                  : null;

        let xpMultiplier = FormatUtils.formatXpMultiplierBreakdown(
            multiplierBreakdown,
            data.lang,
            ExperienceUtils.DEFAULT_XP_MULTIPLIER
        );

        let xpNeeded =
            remainingXp === 0
                ? Lang.getRef('info', 'terms.xpNeededAlreadyReached', data.lang, {
                      TARGET_LEVEL: targetLevel.toLocaleString(),
                      CURRENT_XP: currentXp.toLocaleString(),
                      TARGET_XP: targetXp.toLocaleString(),
                  })
                : Lang.getRef('info', 'terms.xpNeededValue', data.lang, {
                      REMAINING_XP: remainingXp.toLocaleString(),
                      CURRENT_XP: currentXp.toLocaleString(),
                      TARGET_XP: targetXp.toLocaleString(),
                  });

        let voiceContext = isInValidVoiceChannel
            ? Lang.getRef('info', 'terms.voiceEstimateContextInChannel', data.lang, {
                  MEMBERS: numberOfVoiceMembers.toLocaleString(),
              })
            : Lang.getRef('info', 'terms.voiceEstimateContextSolo', data.lang);

        let voiceEstimate =
            voiceMinutes === null
                ? Lang.getRef('info', 'other.na', data.lang)
                : Lang.getRef(
                      'info',
                      voiceMinutes >= 60
                          ? 'terms.voiceMinutesEstimateWithDuration'
                          : 'terms.voiceMinutesEstimate',
                      data.lang,
                      {
                          MINUTES: voiceMinutes.toLocaleString(),
                          UNIT: Lang.getRef(
                              'info',
                              voiceMinutes === 1 ? 'terms.minuteSingular' : 'terms.minutePlural',
                              data.lang
                          ),
                          DURATION:
                              voiceMinutes >= 60
                                  ? FormatUtils.duration(voiceMinutes * 60000, data.lang)
                                  : '',
                          XP_PER_MINUTE: voiceXpPerMinute.toLocaleString(),
                          VOICE_CONTEXT: voiceContext,
                      }
                  );

        let textEstimate =
            averageMessages === null
                ? Lang.getRef('info', 'other.na', data.lang)
                : Lang.getRef('info', 'terms.textMessagesEstimate', data.lang, {
                      MESSAGES: averageMessages.toLocaleString(),
                      UNIT: Lang.getRef(
                          'info',
                          averageMessages === 1 ? 'terms.messageSingular' : 'terms.messagePlural',
                          data.lang
                      ),
                      AVERAGE_XP: FormatUtils.formatMultiplier(averageMessageXp),
                  });

        let embed = Lang.getEmbed('info', 'embeds.levelProgress', data.lang, {
            USER_NAME: member?.displayName ?? intr.user.displayName,
            USER_AVATAR: intr.user.displayAvatarURL(),
            CURRENT_LEVEL: currentLevel.toLocaleString(),
            TARGET_LEVEL: targetLevel.toLocaleString(),
            XP_NEEDED: xpNeeded,
            XP_MULTIPLIER: xpMultiplier,
            VOICE_ESTIMATE: voiceEstimate,
            TEXT_ESTIMATE: textEstimate,
        });

        await InteractionUtils.send(intr, embed);
    }
}
