package com.campustrain.enrollmentservice.service;

import com.baomidou.mybatisplus.core.conditions.Wrapper;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.campustrain.enrollmentservice.client.TrainingClient;
import com.campustrain.enrollmentservice.client.UserClient;
import com.campustrain.enrollmentservice.context.UserContext;
import com.campustrain.enrollmentservice.concurrency.EnrollmentRedisReservationService;
import com.campustrain.enrollmentservice.concurrency.ReservationResult;
import com.campustrain.enrollmentservice.dto.EnrollmentCreateDTO;
import com.campustrain.enrollmentservice.entity.Enrollment;
import com.campustrain.enrollmentservice.exception.BusinessException;
import com.campustrain.enrollmentservice.remote.RemoteResult;
import com.campustrain.enrollmentservice.remote.vo.RemoteTrainingEnrollmentCheckVO;
import com.campustrain.enrollmentservice.remote.vo.RemoteTrainingTitleVO;
import com.campustrain.enrollmentservice.remote.vo.RemoteUserVO;
import com.campustrain.enrollmentservice.vo.EnrollmentVO;
import com.campustrain.enrollmentservice.service.impl.EnrollmentServiceImpl;
import com.campustrain.enrollmentservice.mq.OutboxService;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.transaction.support.SimpleTransactionStatus;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class Stage12EnrollmentTest {
    private UserClient users;
    private TrainingClient trainings;
    private PlatformTransactionManager tx;
    private EnrollmentRedisReservationService reservations;
    private OutboxService outbox;
    private EnrollmentServiceImpl service;
    private RemoteUserVO user;
    private RemoteTrainingEnrollmentCheckVO training;
    private EnrollmentCreateDTO request;

    @BeforeEach
    void setUp() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), "stage12"), Enrollment.class);
        users = mock(UserClient.class);
        trainings = mock(TrainingClient.class);
        tx = mock(PlatformTransactionManager.class);
        reservations = mock(EnrollmentRedisReservationService.class);
        outbox = mock(OutboxService.class);
        when(tx.getTransaction(any())).thenAnswer(inv -> new SimpleTransactionStatus());
        service = spy(new EnrollmentServiceImpl(users, trainings, tx, reservations, outbox));
        doReturn(false).when(service).exists(any());
        doReturn(null).when(service).getOne(any(Wrapper.class));
        doReturn(true).when(service).save(any(Enrollment.class));
        doReturn(true).when(service).update(any(Wrapper.class));
        user = new RemoteUserVO(); user.setId(1L); user.setRole("STUDENT"); user.setStatus(1);
        training = new RemoteTrainingEnrollmentCheckVO(); training.setTrainingId(2L); training.setTeacherId(3L);
        training.setStatus(1); training.setCapacity(10); training.setEnrolledCount(0);
        when(users.getUserById(anyLong())).thenAnswer(inv -> ok(user));
        when(trainings.getTrainingEnrollmentCheck(anyLong())).thenAnswer(inv -> ok(training));
        when(trainings.incrementEnrollmentCount(anyLong())).thenReturn(ok(null));
        when(trainings.decrementEnrollmentCount(anyLong())).thenReturn(ok(null));
        when(trainings.restoreEnrollmentCount(anyLong())).thenReturn(ok(null));
        when(reservations.reserve(anyLong(), anyLong())).thenReturn(ReservationResult.SUCCESS);
        when(reservations.release(anyLong(), anyLong())).thenReturn(ReservationResult.SUCCESS);
        when(outbox.createEnrollmentSuccess(any(), any(), any(), any())).thenReturn(100L);
        request = new EnrollmentCreateDTO(); request.setTrainingId(2L);
        UserContext.set(1L, "STUDENT", "student", "trace");
    }

    @AfterEach void clear() { UserContext.clear(); }

    @Test void firstEnrollmentReservesThenSaves() {
        service.createEnrollment(request);
        verify(trainings).incrementEnrollmentCount(2L); verify(service).save(any(Enrollment.class));
        verify(outbox).createEnrollmentSuccess(any(), eq(1L), eq(2L), eq("trace"));
        verify(outbox, never()).dispatch(any());
        verify(reservations).ensureInitialized(training); verify(reservations).reserve(2L, 1L);
        verify(tx).commit(any()); verify(trainings, never()).decrementEnrollmentCount(anyLong());
    }

    @Test void duplicateStopsBeforeRemoteCalls() {
        doReturn(true).when(service).exists(any());
        assertThrows(BusinessException.class, () -> service.createEnrollment(request));
        verifyNoInteractions(users, trainings);
        verifyNoInteractions(reservations);
    }

    @Test void cancelledRecordIsReactivatedWithoutInsert() {
        Enrollment old = record(0); old.setId(42L);
        doReturn(old).when(service).getOne(any(Wrapper.class));
        assertEquals(42L, service.createEnrollment(request));
        verify(service).update(any(Wrapper.class)); verify(service, never()).save(any(Enrollment.class));
    }

    @Test void rejectedUserAndTrainingConditionsNeverReserve() {
        user.setRole("TEACHER"); assertThrows(BusinessException.class, () -> service.createEnrollment(request));
        user.setRole("STUDENT"); user.setStatus(0); assertThrows(BusinessException.class, () -> service.createEnrollment(request));
        user.setStatus(1); training.setStatus(0); assertThrows(BusinessException.class, () -> service.createEnrollment(request));
        training.setStatus(1); training.setEnrollStartTime(LocalDateTime.now().plusDays(1));
        assertThrows(BusinessException.class, () -> service.createEnrollment(request));
        training.setEnrollStartTime(null); training.setEnrollEndTime(LocalDateTime.now().minusDays(1));
        assertThrows(BusinessException.class, () -> service.createEnrollment(request));
        training.setEnrollEndTime(null); training.setEnrolledCount(10);
        assertThrows(BusinessException.class, () -> service.createEnrollment(request));
        when(trainings.getTrainingEnrollmentCheck(2L)).thenReturn(ok(null));
        assertThrows(BusinessException.class, () -> service.createEnrollment(request));
        verify(trainings, never()).incrementEnrollmentCount(anyLong());
        verifyNoInteractions(reservations);
    }

    @Test void dependencyFailureReturns503WithoutWriting() {
        when(users.getUserById(1L)).thenReturn(RemoteResult.unavailable("unavailable"));
        assertEquals(503, assertThrows(BusinessException.class, () -> service.createEnrollment(request)).getCode());
        when(users.getUserById(1L)).thenReturn(ok(user));
        when(trainings.getTrainingEnrollmentCheck(2L)).thenReturn(RemoteResult.unavailable("unavailable"));
        assertEquals(503, assertThrows(BusinessException.class, () -> service.createEnrollment(request)).getCode());
        verify(service, never()).save(any(Enrollment.class)); verify(trainings, never()).incrementEnrollmentCount(anyLong());
    }

    @Test void failedLocalCommitReleasesReservedPlace() {
        doThrow(new TransactionSystemException("commit failed")).when(tx).commit(any());
        assertThrows(TransactionSystemException.class, () -> service.createEnrollment(request));
        verify(trainings).incrementEnrollmentCount(2L); verify(trainings).decrementEnrollmentCount(2L);
    }

    @Test void countFallbackFailsWithoutLocalWrite() {
        when(trainings.incrementEnrollmentCount(2L)).thenReturn(RemoteResult.unavailable("unavailable"));
        assertEquals(503, assertThrows(BusinessException.class, () -> service.createEnrollment(request)).getCode());
        verify(service, never()).save(any(Enrollment.class));
        verify(trainings, never()).decrementEnrollmentCount(anyLong());
        verify(reservations).release(2L, 1L);
    }

    @Test void compensationFailureDoesNotHideOriginalFailure() {
        doThrow(new TransactionSystemException("commit failed")).when(tx).commit(any());
        when(trainings.decrementEnrollmentCount(2L)).thenReturn(RemoteResult.unavailable("unavailable"));
        TransactionSystemException failure = assertThrows(TransactionSystemException.class, () -> service.createEnrollment(request));
        assertEquals(1, failure.getSuppressed().length);
    }

    @Test void cancelAndDuplicateCancel() {
        Enrollment record = record(1); doReturn(record).when(service).getOne(any(Wrapper.class));
        service.cancelEnrollment(7L); verify(trainings).decrementEnrollmentCount(2L);
        verify(reservations).release(2L, 1L);
        record.setStatus(0); assertThrows(BusinessException.class, () -> service.cancelEnrollment(7L));
        verify(trainings, times(1)).decrementEnrollmentCount(2L);
    }

    @Test void failedCancellationCommitRestoresPlace() {
        doReturn(record(1)).when(service).getOne(any(Wrapper.class));
        doThrow(new TransactionSystemException("commit failed")).when(tx).commit(any());
        assertThrows(TransactionSystemException.class, () -> service.cancelEnrollment(7L));
        verify(trainings).decrementEnrollmentCount(2L); verify(trainings).restoreEnrollmentCount(2L);
    }

    @Test void rosterChecksRoleAndOwnership() {
        assertThrows(BusinessException.class, () -> service.getTrainingEnrollments(2L, 1, 10, null));
        UserContext.set(1L, "TEACHER", "teacher", "trace"); user.setRole("TEACHER");
        assertThrows(BusinessException.class, () -> service.getTrainingEnrollments(2L, 1, 10, null));
        training.setTeacherId(1L);
        doReturn(new Page<Enrollment>(1, 10, 0)).when(service).page(any(Page.class), any(Wrapper.class));
        assertEquals(0, service.getTrainingEnrollments(2L, 1, 10, null).getTotal());
        UserContext.set(1L, "ADMIN", "admin", "trace"); user.setRole("ADMIN"); training.setTeacherId(3L);
        assertEquals(0, service.getTrainingEnrollments(2L, 1, 10, null).getTotal());
        assertEquals(0, service.getMyEnrollments(1, 10, 1).getTotal());
    }

    @Test void myEnrollmentsIncludesTrainingTitleFromOneBatchCall() {
        Page<Enrollment> records = new Page<>(1, 10, 1);
        records.setRecords(List.of(record(1)));
        doReturn(records).when(service).page(any(Page.class), any(Wrapper.class));
        RemoteTrainingTitleVO title = new RemoteTrainingTitleVO();
        title.setTrainingId(2L); title.setTrainingTitle("Java 微服务实战");
        when(trainings.getTrainingTitles(anyList())).thenReturn(ok(List.of(title)));

        EnrollmentVO result = service.getMyEnrollments(1, 10, null).getRecords().get(0);

        assertEquals("Java 微服务实战", result.getTrainingTitle());
        verify(trainings).getTrainingTitles(List.of(2L));
    }

    @Test void missingOrUnavailableTrainingTitleDoesNotFailList() {
        Page<Enrollment> records = new Page<>(1, 10, 1);
        records.setRecords(List.of(record(1)));
        doReturn(records).when(service).page(any(Page.class), any(Wrapper.class));
        when(trainings.getTrainingTitles(anyList())).thenReturn(ok(List.of()));

        EnrollmentVO missingTitleResult = service.getMyEnrollments(1, 10, null).getRecords().get(0);

        assertNull(missingTitleResult.getTrainingTitle());
        when(trainings.getTrainingTitles(anyList())).thenThrow(new RuntimeException("training unavailable"));
        EnrollmentVO unavailableResult = service.getMyEnrollments(1, 10, null).getRecords().get(0);
        assertNull(unavailableResult.getTrainingTitle());
    }

    private Enrollment record(int status) {
        Enrollment e = new Enrollment(); e.setId(7L); e.setUserId(1L); e.setTrainingId(2L); e.setStatus(status); return e;
    }

    private static <T> RemoteResult<T> ok(T data) {
        RemoteResult<T> result = new RemoteResult<>(); result.setCode(200); result.setData(data); return result;
    }
}
