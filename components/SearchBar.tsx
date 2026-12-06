import React from 'react';
import { View, TextInput, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';

type Props = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
};

export function SearchBar({ value, onChange, placeholder }: Props) {
  return (
    <View style={styles.wrap}>
      <Ionicons name="search" size={16} color={theme.colors.textDim} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder || 'Geçmişte ara...'}
        placeholderTextColor={theme.colors.textDim}
        style={styles.input}
        returnKeyType="search"
      />
      {value.length > 0 && (
        <Pressable onPress={() => onChange('')}>
          <Ionicons name="close-circle" size={16} color={theme.colors.textDim} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginVertical: 8,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  input: { flex: 1, fontSize: 13, color: theme.colors.text, paddingVertical: 6 },
});
