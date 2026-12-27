import React from 'react';
import {
  Cherry,
  Compass,
  Crown,
  Flame,
  Gamepad2,
  Gem,
  Ruler,
  Shield,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { BadgeIconId } from '../core/achievements';

interface BadgeIconProps {
  id: BadgeIconId;
  className?: string;
}

export const BadgeIcon: React.FC<BadgeIconProps> = ({ id, className = 'w-5 h-5' }) => {
  switch (id) {
    case 'cherry':
      return <Cherry className={className} strokeWidth={2.2} />;
    case 'gem':
      return <Gem className={className} strokeWidth={2.2} />;
    case 'compass':
      return <Compass className={className} strokeWidth={2.2} />;
    case 'flame':
      return <Flame className={className} strokeWidth={2.2} />;
    case 'trophy':
      return <Trophy className={className} strokeWidth={2.2} />;
    case 'shield':
      return <Shield className={className} strokeWidth={2.2} />;
    case 'crown':
      return <Crown className={className} strokeWidth={2.2} />;
    case 'sparkles':
      return <Sparkles className={className} strokeWidth={2.2} />;
    case 'ruler':
      return <Ruler className={className} strokeWidth={2.2} />;
    case 'gamepad':
      return <Gamepad2 className={className} strokeWidth={2.2} />;
  }
};
