import { router } from 'expo-router';
import { Linking } from 'react-native';
import { Body, Button, Card, Eyebrow, Muted, Row } from '@/components/ui';
import { space } from '@/constants/theme';
import { isFr } from '@/lib/i18n';
import { useSync } from '@/lib/sync';

const NEW = 'https://remeed.fr/';

/** Only in the last build for the old address: how to move to remeed.fr. */
export function MovedCard() {
  const { status } = useSync();
  const account = status !== 'off';
  return (
    <Card testID="moved" style={{ gap: space.md }}>
      <Eyebrow>{isFr ? 'Nouvelle adresse' : 'New address'}</Eyebrow>
      <Body>{isFr ? 'remeed déménage sur remeed.fr' : 'remeed is moving to remeed.fr'}</Body>
      <Muted>
        {account
          ? isFr
            ? 'Ouvrez remeed.fr dans Safari, ajoutez-la à l’écran d’accueil et connectez-vous : tout y est. Activez-y les notifications, puis supprimez cette ancienne app.'
            : 'Open remeed.fr in Safari, add it to the home screen and sign in: everything is there. Turn notifications on, then delete this old app.'
          : isFr
            ? 'Vos données ne sont que sur cet appareil. Exportez-les ici, ouvrez remeed.fr dans Safari, ajoutez-la à l’écran d’accueil, puis importez le fichier dans Réglages → Mes données.'
            : 'Your data is only on this device. Export it here, open remeed.fr in Safari, add it to the home screen, then import the file in Settings → My data.'}
      </Muted>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        {account ? null : <Button icon="download-outline" label={isFr ? 'Exporter mes données' : 'Export my data'} onPress={() => router.push('/settings/data')} />}
        <Button variant={account ? 'primary' : 'soft'} icon="open-outline" label={isFr ? 'Ouvrir remeed.fr' : 'Open remeed.fr'} onPress={() => void Linking.openURL(NEW)} />
      </Row>
    </Card>
  );
}
