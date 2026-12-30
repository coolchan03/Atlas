/** A project's picture: the chosen image, else its icon, else its first letter. A locked project never shows the image. */
import React, { useState } from 'react';
import { Image, StyleSheet, Text, type TextStyle } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import type { Project } from '../types';
import { projectIconName } from './projectIcons';

interface Props {
  project: Pick<Project, 'id' | 'name' | 'iconName' | 'iconImage' | 'pinVerifier'>;
  size: number;
  color: string;
  letterStyle: TextStyle;
  folder?: boolean;
  iconTestID?: string;
}

export const ProjectBadge: React.FC<Props> = ({ project, size, color, letterStyle, folder, iconTestID }) => {
  const [broken, setBroken] = useState('');
  const image = !project.pinVerifier && project.iconImage && project.iconImage !== broken ? project.iconImage : null;
  if (image) {
    return (
      <Image source={{ uri: image }} onError={() => setBroken(image)} style={[styles.image, { width: size * 1.6, height: size * 1.6 }]}
        accessibilityLabel={`${project.name} image`} testID={`project-image-${project.id}`} />
    );
  }
  const icon = projectIconName(project, folder);
  if (icon) return <Icon name={icon} size={size} color={color} testID={iconTestID} />;
  return <Text style={letterStyle}>{project.name.charAt(0).toUpperCase()}</Text>;
};

const styles = StyleSheet.create({ image: { borderRadius: 4, resizeMode: 'cover' } });
