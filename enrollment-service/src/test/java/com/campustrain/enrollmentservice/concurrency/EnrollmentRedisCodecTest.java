package com.campustrain.enrollmentservice.concurrency;

import com.campustrain.enrollmentservice.mapper.EnrollmentMapper;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.redisson.Redisson;
import org.redisson.api.RedissonClient;
import org.redisson.client.codec.StringCodec;
import org.redisson.config.Config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class EnrollmentRedisCodecTest {

    @Test
    @EnabledIfEnvironmentVariable(named = "CAMPUS_TEST_REDIS_ADDRESS", matches = ".+")
    void releasesInitializedAndLegacyMembersWithoutLeakingStock() {
        Config config = new Config();
        var server = config.useSingleServer()
                .setAddress(System.getenv("CAMPUS_TEST_REDIS_ADDRESS"));
        String password = System.getenv("CAMPUS_TEST_REDIS_PASSWORD");
        if (password != null && !password.isBlank()) {
            server.setPassword(password);
        }
        RedissonClient redis = Redisson.create(config);
        long trainingId = ThreadLocalRandom.current().nextLong(1L << 61, 1L << 62);
        String usersKey = EnrollmentRedisKeys.users(trainingId);
        String markerKey = EnrollmentRedisKeys.initialized(trainingId);
        String stockKey = EnrollmentRedisKeys.stock(trainingId);
        var stock = redis.getBucket(stockKey, StringCodec.INSTANCE);
        boolean ownsKeys = false;
        try {
            assertEquals(0, redis.getKeys().countExists(stockKey, usersKey, markerKey));
            var service = new EnrollmentRedisReservationService(
                    redis, mock(EnrollmentMapper.class));
            service.loadScripts();
            assertTrue(stock.setIfAbsent("0"));
            ownsKeys = true;
            redis.getBucket(markerKey, StringCodec.INSTANCE).set("1");
            redis.<String>getSet(usersKey, StringCodec.INSTANCE).addAll(List.of("1001", "1003"));
            redis.<String>getSet(usersKey).addAll(List.of("1002", "1003"));

            assertEquals(ReservationResult.DUPLICATE, service.reserve(trainingId, 1001L));
            assertEquals(ReservationResult.DUPLICATE, service.reserve(trainingId, 1002L));
            assertEquals(ReservationResult.SUCCESS, service.release(trainingId, 1001L));
            assertEquals(ReservationResult.SUCCESS, service.release(trainingId, 1002L));
            assertEquals(ReservationResult.SUCCESS, service.release(trainingId, 1003L));
            assertEquals("3", stock.get());
            assertEquals(0, redis.getSet(usersKey, StringCodec.INSTANCE).size());
            assertEquals(ReservationResult.SUCCESS, service.reserve(trainingId, 1004L));
            assertTrue(redis.<String>getSet(usersKey, StringCodec.INSTANCE).contains("1004"));
            assertEquals("2", stock.get());
        } finally {
            if (ownsKeys) {
                redis.getKeys().delete(stockKey, usersKey, markerKey);
            }
            redis.shutdown();
        }
    }
}
